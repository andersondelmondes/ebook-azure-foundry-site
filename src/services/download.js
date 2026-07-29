const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const config = require('../config');
const db = require('../database');
const { businessLog } = require('../logger');

function generateDownloadToken(orderId, expiryHours = config.download.expiryHours) {
  const expiresAtSec = Math.floor(Date.now() / 1000) + expiryHours * 3600;
  const payload = `${orderId}.${expiresAtSec}`;
  const signature = crypto
    .createHmac('sha256', config.download.tokenSecret)
    .update(payload)
    .digest('hex');
  return `${payload}.${signature}`;
}

function validateDownloadToken(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return { valid: false, reason: 'malformed' };
  const [orderId, expiresAt, signature] = parts;

  const exp = parseInt(expiresAt, 10);
  if (Number.isNaN(exp) || exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: 'expired' };
  }

  const expected = crypto
    .createHmac('sha256', config.download.tokenSecret)
    .update(`${orderId}.${expiresAt}`)
    .digest('hex');

  try {
    const a = Buffer.from(signature, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return { valid: false, reason: 'invalid_signature' };
    const ok = crypto.timingSafeEqual(a, b);
    return { valid: ok, orderId: ok ? orderId : null, expiresAt: exp, reason: ok ? null : 'invalid_signature' };
  } catch {
    return { valid: false, reason: 'invalid_signature' };
  }
}

function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function recordToken(token, orderId) {
  const tokenHash = sha256(token);
  const expiresInIso = new Date(Date.now() + config.download.expiryHours * 3600 * 1000).toISOString();
  const id = uuidv4();
  db.prepare(
    `INSERT INTO download_tokens
     (id, order_id, token_hash, expires_at, max_uses, current_uses)
     VALUES (?, ?, ?, ?, ?, 0)`
  ).run(id, orderId, tokenHash, expiresInIso, config.download.maxUses);
}

function consumeDownloadToken(token) {
  const validation = validateDownloadToken(token);
  if (!validation.valid) {
    businessLog.warn('download.invalid_token', { reason: validation.reason });
    return { ok: false, reason: validation.reason };
  }

  const tokenHash = sha256(token);
  const record = db
    .prepare(`SELECT * FROM download_tokens WHERE token_hash = ? AND order_id = ?`)
    .get(tokenHash, validation.orderId);

  if (!record) return { ok: false, reason: 'not_found' };
  if (record.revoked_at) return { ok: false, reason: 'revoked' };
  if (new Date(record.expires_at) < new Date()) {
    businessLog.info('downloadExpired', { orderId: validation.orderId });
    return { ok: false, reason: 'expired' };
  }
  if (record.current_uses >= record.max_uses) {
    return { ok: false, reason: 'max_uses_reached' };
  }

  db.prepare(`UPDATE download_tokens SET current_uses = current_uses + 1 WHERE id = ?`).run(record.id);
  businessLog.info('downloadAccessed', { orderId: validation.orderId, uses: record.current_uses + 1 });
  return { ok: true, orderId: validation.orderId, remaining: record.max_uses - (record.current_uses + 1) };
}

function findProductFilePath(productId) {
  const product = db.prepare(`SELECT file_path FROM products WHERE id = ? AND active = 1`).get(productId);
  if (!product) return null;
  const abs = path.isAbsolute(product.file_path)
    ? product.file_path
    : path.join(config.filesDir, product.file_path);
  if (!fs.existsSync(abs)) return null;
  return abs;
}

module.exports = {
  generateDownloadToken,
  validateDownloadToken,
  recordToken,
  consumeDownloadToken,
  findProductFilePath,
  sha256,
};