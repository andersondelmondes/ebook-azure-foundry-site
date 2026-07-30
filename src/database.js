const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_method TEXT CHECK(payment_method IN ('pix','card','checkout-pro')) NOT NULL,
  status TEXT CHECK(status IN ('pending','approved','rejected','refunded','expired')) DEFAULT 'pending',
  mp_payment_id TEXT,
  mp_status TEXT,
  idempotency_key TEXT UNIQUE,
  download_token TEXT UNIQUE,
  download_token_expires_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(customer_email);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_mp_id ON orders(mp_payment_id);
CREATE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(idempotency_key);

CREATE TABLE IF NOT EXISTS payment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT REFERENCES orders(id),
  event_type TEXT NOT NULL,
  event_data TEXT NOT NULL,
  received_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_order ON payment_events(order_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  order_id TEXT,
  response_status INTEGER,
  response_body TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON idempotency_keys(expires_at);

CREATE TABLE IF NOT EXISTS download_tokens (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  max_uses INTEGER DEFAULT 3,
  current_uses INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_download_tokens_hash ON download_tokens(token_hash);
`;

const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(SCHEMA);

// Migration: se a tabela orders foi criada com constraint antiga (sem 'checkout-pro'),
// drop e recria — seguro porque volume novo ainda nao tem pedidos em producao.
const checkConstraint = db.prepare(
  `SELECT sql FROM sqlite_master WHERE type='table' AND name='orders'`
).get();
const currentSql = (checkConstraint && checkConstraint.sql) || '';
if (currentSql && !currentSql.includes("'checkout-pro'")) {
  db.exec('DROP TABLE IF EXISTS payment_events'); // FK
  db.exec('DROP TABLE orders');
  db.exec(SCHEMA);
}

// Migration: adicionar customer_cpf se nao existir
const cpfCol = db.prepare(
  `SELECT COUNT(*) as c FROM pragma_table_info('orders') WHERE name='customer_cpf'`
).get().c;
if (cpfCol === 0) {
  db.exec(`ALTER TABLE orders ADD COLUMN customer_cpf TEXT`);
}

// Migration: atualizar preco para R$ 1,00 (teste)
db.prepare(`UPDATE products SET price_cents = 100 WHERE id = 'ebook-azure-foundry-ai'`).run();

// Auto-seed: se nao houver produtos, cria o produto padrao (idempotente)
const count = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
if (count === 0) {
  db.prepare(
    `INSERT INTO products (id, title, description, price_cents, file_path, active)
     VALUES (?, ?, ?, ?, ?, 1)`
  ).run(
    'ebook-azure-foundry-ai',
    'Azure Foundry AI - Guia para Certificacao AI-901',
    'Ebook + bonus (mapa mental, comparativos, labs Python, simulado).',
    100,
    'ebook-azure-foundry.pdf'
  );
}

module.exports = db;