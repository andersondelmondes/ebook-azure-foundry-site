const express = require('express');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const config = require('../src/config');
const db = require('../src/database');
const { consumeDownloadToken, findProductFilePath } = require('../src/services/download');
const { HttpError } = require('../src/middleware/error');
const { logger, businessLog } = require('../src/logger');

const router = express.Router();

router.get('/', (req, res) => {
  const product = db.prepare(`SELECT * FROM products WHERE active = 1 ORDER BY created_at DESC LIMIT 1`).get();
  res.render('index', {
    title: 'Azure Foundry AI — Guia para Certificacao AI-901',
    product,
    publicKey: config.mp.publicKey,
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