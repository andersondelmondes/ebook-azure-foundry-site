require('dotenv').config();
const db = require('../src/database');
const { v4: uuidv4 } = require('uuid');

const PRODUCTS = [
  {
    id: 'ebook-azure-foundry-ai',
    title: 'Azure Foundry AI - Guia para Certificacao AI-901',
    description: 'Ebook + bonus (mapa mental, comparativos, labs Python, simulado).',
    price_cents: 2990,
    file_path: 'ebook-azure-foundry.pdf',
    active: 1,
  },
];

const existing = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
db.prepare('DELETE FROM products WHERE active = 0').run();

PRODUCTS.forEach(p => {
  db.prepare(
    `INSERT INTO products (id, title, description, price_cents, file_path, active)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title=excluded.title, description=excluded.description,
       price_cents=excluded.price_cents, file_path=excluded.file_path`
  ).run(p.id, p.title, p.description, p.price_cents, p.file_path, p.active);
});

console.log('Seed OK. Produtos:');
const rows = db.prepare('SELECT id, title, price_cents FROM products').all();
rows.forEach(r => console.log('  -', r.id, '|', r.title, '| R$ ' + (r.price_cents / 100).toFixed(2)));