const db = require('../src/database');
const config = require('../src/config');
const emailService = require('../src/services/email');
const { generateDownloadToken, recordToken } = require('../src/services/download');
const { businessLog, logger } = require('../src/logger');

/** Emite (ou reemite) link de download apos pagamento aprovado. Idempotente. */
async function issueDownloadLinkIfNeeded(orderId, email, name) {
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
  if (!order || order.status !== 'approved') return null;

  // Se ja tem token valido, nao recria
  if (order.download_token && order.download_token_expires_at && new Date(order.download_token_expires_at) > new Date()) {
    return `${config.publicUrl}/download/${order.download_token}`;
  }

  const token = generateDownloadToken(order.id);
  const expiresAt = new Date(Date.now() + config.download.expiryHours * 3600 * 1000).toISOString();
  db.prepare(
    `UPDATE orders SET download_token = ?, download_token_expires_at = ?, updated_at=datetime('now') WHERE id = ?`
  ).run(token, expiresAt, order.id);
  recordToken(token, order.id);

  const downloadUrl = `${config.publicUrl}/download/${token}`;
  businessLog.info('downloadLinkIssued', { orderId: order.id });

  try {
    await emailService.sendWelcome({ name, email, downloadUrl, orderId: order.id });
  } catch (err) {
    logger.error('email.send_welcome_error', { orderId: order.id, error: err.message });
  }
  return downloadUrl;
}

module.exports = { issueDownloadLinkIfNeeded };