const express = require('express');
const db = require('../src/database');
const paymentService = require('../src/services/payment');
const emailService = require('../src/services/email');
const { issueDownloadLinkIfNeeded } = require('./payment-helpers');
const { businessLog, logger } = require('../src/logger');

const router = express.Router();

router.post('/mp', async (req, res) => {
  res.status(200).json({ received: true });

  const validation = paymentService.verifyWebhookSignature(req);
  if (!validation.valid) {
    businessLog.warn('webhookInvalid', { reason: validation.reason, ip: req.ip });
    return;
  }

  const { type, action, data } = req.body || {};
  if (type !== 'payment' || !data?.id) {
    businessLog.info('webhook.ignored', { type, action });
    return;
  }

  const mpPaymentId = String(data.id);
  const order = db.prepare(`SELECT * FROM orders WHERE mp_payment_id = ?`).get(mpPaymentId);
  if (!order) {
    businessLog.info('webhook.unknown_payment', { mpPaymentId });
    return;
  }

  // idempotencia: ja processado?
  const already = db
    .prepare(`SELECT id FROM payment_events WHERE order_id = ? AND event_type = ? AND json_extract(event_data, '$.action') = ? LIMIT 1`)
    .get(order.id, type, action);
  db.prepare(
    `INSERT INTO payment_events (order_id, event_type, event_data) VALUES (?, ?, ?)`
  ).run(order.id, type, JSON.stringify(req.body || {}));
  if (already) {
    businessLog.info('webhook.duplicate', { orderId: order.id, mpPaymentId });
    return;
  }

  try {
    const mpPayment = await paymentService.getPayment(mpPaymentId);
    const status = mpPayment.status;

    db.prepare(
      `UPDATE orders SET mp_status = ?, status = ?, updated_at=datetime('now') WHERE id = ?`
    ).run(status, normalizeStatus(status), order.id);

    businessLog.info('webhookReceived', { orderId: order.id, mpPaymentId, status });

    if (normalizeStatus(status) === 'approved' && order.status !== 'approved') {
      await issueDownloadLinkIfNeeded(order.id, order.customer_email, order.customer_name);
    }
    if (normalizeStatus(status) === 'rejected') {
      businessLog.warn('paymentRejected', { orderId: order.id, mpPaymentId });
    }
  } catch (err) {
    logger.error('webhook.process_error', { error: err.message, orderId: order.id });
  }
});

function normalizeStatus(s) {
  return s === 'approved' ? 'approved' : s === 'rejected' ? 'rejected' : 'pending';
}

module.exports = router;