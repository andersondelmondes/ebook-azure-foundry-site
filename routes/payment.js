const express = require('express');
const { v4: uuidv4 } = require('uuid');

const db = require('../src/database');
const config = require('../src/config');
const paymentService = require('../src/services/payment');
const { IS_SANDBOX } = require('../src/services/payment');
const emailService = require('../src/services/email');
const { generateDownloadToken, recordToken } = require('../src/services/download');
const { issueDownloadLinkIfNeeded } = require('./payment-helpers');
const { checkoutSchema, cardCheckoutSchema, regenerateSchema } = require('../src/validators/checkout');
const { idempotencyMiddleware } = require('../src/middleware/idempotency');
const { HttpError } = require('../src/middleware/error');
const { businessLog, logger } = require('../src/logger');

const router = express.Router();

function getProduct(productId) {
  return db.prepare(`SELECT * FROM products WHERE id = ? AND active = 1`).get(productId);
}

function createOrder({ idempotencyKey, product, name, email, paymentMethod }) {
  const orderId = uuidv4();
  db.prepare(
    `INSERT INTO orders
     (id, product_id, customer_name, customer_email, amount_cents, payment_method, status, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).run(orderId, product.id, name, email, product.price_cents, paymentMethod, idempotencyKey);
  return orderId;
}

// ----------------- POST /api/checkout (Checkout Pro - redirect) -----------------
// Em sandbox (APP_USR-) usa sandbox_init_point. Em producao usa init_point.
router.post('/checkout', idempotencyMiddleware({ required: true }), async (req, res, next) => {
  let parsed;
  try {
    parsed = checkoutSchema.parse(req.body);
  } catch (err) {
    err.isZodError = true;
    return next(err);
  }

  const product = getProduct(parsed.productId);
  if (!product) return next(new HttpError(404, 'Produto nao encontrado'));

  const orderId = createOrder({
    idempotencyKey: req.idempotencyKey,
    product,
    name: parsed.name,
    email: parsed.email,
    paymentMethod: 'checkout-pro',
  });

  try {
    const pref = await paymentService.createCheckoutPreference({
      productId: product.id,
      title: product.title,
      priceCents: product.price_cents,
      payerEmail: parsed.email,
      idempotencyKey: req.idempotencyKey,
    });

    db.prepare(
      `UPDATE orders SET mp_payment_id = ?, mp_status = 'pending', updated_at=datetime('now') WHERE id = ?`
    ).run(pref.preferenceId, orderId);

    businessLog.info('paymentCreated', {
      orderId,
      mpPreferenceId: pref.preferenceId,
      method: 'checkout-pro',
      sandbox: pref.sandbox,
    });

    return res.status(200).json({
      orderId,
      preferenceId: pref.preferenceId,
      checkoutUrl: pref.checkoutUrl,
      sandbox: pref.sandbox,
    });
  } catch (err) {
    db.prepare(`UPDATE orders SET status = 'rejected', mp_status = 'error', updated_at=datetime('now') WHERE id = ?`).run(orderId);
    return next(err);
  }
});

// ----------------- POST /api/pix -----------------
router.post('/pix', idempotencyMiddleware({ required: true }), async (req, res, next) => {
  let parsed;
  try {
    parsed = checkoutSchema.parse(req.body);
  } catch (err) {
    err.isZodError = true;
    return next(err);
  }

  const product = getProduct(parsed.productId);
  if (!product) return next(new HttpError(404, 'Produto nao encontrado'));

  const orderId = createOrder({
    idempotencyKey: req.idempotencyKey,
    product,
    name: parsed.name,
    email: parsed.email,
    paymentMethod: 'pix',
  });

  try {
    const pix = await paymentService.createPixPayment({
      idempotencyKey: req.idempotencyKey,
      amountCents: product.price_cents,
      email: parsed.email,
      description: product.title,
    });

    db.prepare(
      `UPDATE orders SET mp_payment_id = ?, mp_status = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(pix.mpPaymentId, pix.status, orderId);

    businessLog.info('paymentCreated', { orderId, mpPaymentId: pix.mpPaymentId, amountCents: product.price_cents, method: 'pix' });

    return res.status(200).json({
      orderId,
      mpPaymentId: pix.mpPaymentId,
      qrCodeBase64: pix.qrCodeBase64,
      copyPaste: pix.copyPaste,
      expiresAt: pix.expiresAt,
      amount: product.price_cents,
    });
  } catch (err) {
    db.prepare(`UPDATE orders SET status = 'rejected', mp_status = 'error', updated_at=datetime('now') WHERE id = ?`).run(orderId);
    return next(err);
  }
});

// ----------------- POST /api/card -----------------
router.post('/card', idempotencyMiddleware({ required: true }), async (req, res, next) => {
  let parsed;
  try {
    parsed = cardCheckoutSchema.parse(req.body);
  } catch (err) {
    err.isZodError = true;
    return next(err);
  }

  const product = getProduct(parsed.productId);
  if (!product) return next(new HttpError(404, 'Produto nao encontrado'));

  const orderId = createOrder({
    idempotencyKey: req.idempotencyKey,
    product,
    name: parsed.name,
    email: parsed.email,
    paymentMethod: 'card',
  });

  try {
    const card = await paymentService.createCardPayment({
      idempotencyKey: req.idempotencyKey,
      amountCents: product.price_cents,
      cardToken: parsed.cardToken,
      email: parsed.email,
      description: product.title,
      installments: parsed.installments,
    });

    db.prepare(
      `UPDATE orders SET mp_payment_id = ?, mp_status = ?, status = ?, updated_at=datetime('now') WHERE id = ?`
    ).run(card.mpPaymentId, card.status, normalizeStatus(card.status), orderId);

    businessLog.info('paymentCreated', { orderId, mpPaymentId: card.mpPaymentId, method: 'card', status: card.status });

    if (normalizeStatus(card.status) === 'approved') {
      await issueDownloadLinkIfNeeded(orderId, parsed.email, parsed.name);
    }

    return res.status(200).json({
      orderId,
      mpPaymentId: card.mpPaymentId,
      status: normalizeStatus(card.status),
      detail: card.detail,
    });
  } catch (err) {
    db.prepare(`UPDATE orders SET status='rejected', mp_status='error', updated_at=datetime('now') WHERE id=?`).run(orderId);
    return next(err);
  }
});

function normalizeStatus(s) {
  return s === 'approved' ? 'approved' : s === 'rejected' ? 'rejected' : 'pending';
}

// ----------------- POST /api/download/regenerate -----------------
router.post('/download/regenerate', async (req, res, next) => {
  let parsed;
  try {
    parsed = regenerateSchema.parse(req.body);
  } catch (err) {
    err.isZodError = true;
    return next(err);
  }

  const order = db
    .prepare(`SELECT * FROM orders WHERE customer_email = ? AND status = 'approved' ORDER BY created_at DESC LIMIT 1`)
    .get(parsed.email);

  if (!order) return next(new HttpError(404, 'Nenhum pedido aprovado encontrado para este email'));

  db.prepare(`UPDATE download_tokens SET revoked_at=datetime('now') WHERE order_id=?`)
    .run(order.id);

  const token = generateDownloadToken(order.id);
  db.prepare(
    `UPDATE orders SET download_token = ?, download_token_expires_at = ?, updated_at=datetime('now') WHERE id = ?`
  ).run(token, new Date(Date.now() + config.download.expiryHours * 3600 * 1000).toISOString(), order.id);
  recordToken(token, order.id);

  const downloadUrl = `${config.publicUrl}/download/${token}`;
  try {
    await emailService.sendWelcome({
      name: order.customer_name,
      email: parsed.email,
      downloadUrl,
      orderId: order.id,
    });
  } catch (err) {
    logger.error('download.regenerate_email_error', { error: err.message });
  }

  return res.status(200).json({ ok: true, downloadUrl });
});

module.exports = router;