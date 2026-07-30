const path = require('path');
const fs = require('fs');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const config = {
  env: process.env.NODE_ENV || 'development',
  isProd: (process.env.NODE_ENV || '') === 'production',
  port: parseInt(process.env.PORT || '3000', 10),

  publicUrl: process.env.PUBLIC_URL || 'http://localhost:3000',

  dbPath: process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'orders.db'),
  filesDir: process.env.FILES_DIR || path.join(__dirname, '..', 'data', 'files'),
  logsDir: process.env.LOGS_DIR || path.join(__dirname, '..', 'data', 'logs'),

  mp: {
    accessToken: process.env.MP_ACCESS_TOKEN || '',
    publicKey: process.env.MP_PUBLIC_KEY || '',
    webhookSecret: process.env.MP_WEBHOOK_SECRET || '',
    sandbox: String(process.env.MP_SANDBOX || 'false').toLowerCase() === 'true',
  },

  email: {
    provider: process.env.EMAIL_PROVIDER || 'resend',
    resendApiKey: process.env.RESEND_API_KEY || '',
    from: process.env.EMAIL_FROM || 'Rodolfo Barbosa <noreply@datasquad.com.br>',
    admin: process.env.ADMIN_EMAIL || 'rodolfo@datasquad.com.br',
  },

  download: {
    tokenSecret: process.env.DOWNLOAD_TOKEN_SECRET || 'dev-secret-change-me',
    expiryHours: parseInt(process.env.DOWNLOAD_EXPIRY_HOURS || '24', 10),
    maxUses: parseInt(process.env.DOWNLOAD_MAX_USES || '3', 10),
  },

  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),

  logLevel: process.env.LOG_LEVEL || 'info',
};

[
  path.dirname(config.dbPath),
  config.filesDir,
  config.logsDir,
].forEach(ensureDir);

if (!config.mp.accessToken && config.isProd) {
  console.error('[fatal] MP_ACCESS_TOKEN ausente em producao');
  process.exit(1);
}

module.exports = config;