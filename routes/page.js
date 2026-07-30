const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('../src/config');
const { IS_SANDBOX } = require('../src/services/payment');
const db = require('../src/database');
const { consumeDownloadToken, findProductFilePath } = require('../src/services/download');
const { issueDownloadLinkIfNeeded } = require('./payment-helpers');
const { HttpError } = require('../src/middleware/error');
const { logger, businessLog } = require('../src/logger');

const router = express.Router();

router.get('/test-pix', (req, res) => {
  res.render('test-pix', { title: 'Teste PIX' });
});

router.get('/', (req, res) => {
  const product = db.prepare(`SELECT * FROM products WHERE active = 1 ORDER BY created_at DESC LIMIT 1`).get();
  res.render('index', {
    title: 'Azure Foundry AI — Guia para Certificacao AI-901',
    product,
    publicKey: config.mp.publicKey,
    isSandbox: IS_SANDBOX,
    cacheVersion: Date.now().toString(36),
  });
});

router.get('/obrigado/:orderId', (req, res, next) => {
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(req.params.orderId);
  if (!order) return next(new HttpError(404, 'Pedido nao encontrado'));
  res.render('obrigado', {
    title: 'Obrigado pela compra',
    order,
  });
});

// Rotas de retorno do Checkout Pro (redirect do Mercado Pago)
router.get('/obrigado/success', (req, res, next) => {
  const prefId = req.query.preference_id;
  const orderId = findOrderByPreference(prefId);
  if (!orderId) return next(new HttpError(404, 'Pedido nao encontrado'));

  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
  if (!order) return next(new HttpError(404, 'Pedido nao encontrado'));

  // Em sandbox, o pagamento pode ja vir approved — emite link se ainda nao tem
  const paymentId = req.query.payment_id;
  if (paymentId && paymentId !== 'null') {
    db.prepare(
      `UPDATE orders SET mp_payment_id = ?, status = 'approved', mp_status = 'approved',
       updated_at = datetime('now') WHERE id = ? AND mp_payment_id IS NULL`
    ).run(String(paymentId), orderId);
  }
  if (order.status === 'pending' && req.query.status === 'approved') {
    issueDownloadLinkIfNeeded(orderId, order.customer_email, order.customer_name);
  }
  res.redirect(302, `${config.publicUrl}/obrigado/${orderId}`);
});

router.get('/obrigado/failure', (req, res) => {
  res.render('error', {
    title: 'Pagamento nao aprovado',
    statusCode: 200,
    message: 'O pagamento nao foi aprovado. Tente novamente.',
    requestId: req.id,
  });
});

router.get('/obrigado/pending', (req, res) => {
  res.render('error', {
    title: 'Pagamento pendente',
    statusCode: 200,
    message: 'Seu pagamento esta sendo processado. Voce recebera o ebook por email apos a confirmacao.',
    requestId: req.id,
  });
});

function findOrderByPreference(prefId) {
  if (!prefId) return null;
  const order = db.prepare(`SELECT id FROM orders WHERE mp_payment_id = ? ORDER BY created_at DESC LIMIT 1`).get(prefId);
  return order ? order.id : null;
}

router.get('/download/:token', (req, res, next) => {
  const result = consumeDownloadToken(req.params.token);
  if (!result.ok) {
    if (result.reason === 'expired') return res.status(410).render('error', { title: 'Link expirado', statusCode: 410, message: 'Este link expirou. Solicite um novo por email.', requestId: req.id });
    if (result.reason === 'max_uses_reached') return res.status(429).render('error', { title: 'Limite atingido', statusCode: 429, message: 'Voce atingiu o limite de downloads. Solicite um novo link.', requestId: req.id });
    return res.status(401).render('error', { title: 'Link invalido', statusCode: 401, message: 'Token invalido ou nao encontrado.', requestId: req.id });
  }

  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(result.orderId);
  if (!order || order.status !== 'approved') {
    return res.status(403).render('error', { title: 'Acesso negado', statusCode: 403, message: 'Pedido ainda nao confirmado.', requestId: req.id });
  }

  const filePath = findProductFilePath(order.product_id);
  if (!filePath) {
    logger.error('download.file_not_found', { orderId: order.id, productId: order.product_id });
    return next(new HttpError(404, 'Arquivo do produto nao encontrado'));
  }

  businessLog.info('downloadAccessed', { orderId: order.id, remaining: result.remaining });

  const filename = 'azure-foundry-ai-guia.pdf';
  res.download(filePath, filename, err => {
    if (err) logger.error('download.stream_error', { error: err.message });
  });
});

module.exports = router;