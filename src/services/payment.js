const crypto = require('crypto');
const { MercadoPagoConfig, Payment } = require('mercadopago');
const config = require('../config');
const { businessLog, logger } = require('../logger');
const { wrapMpError } = require('./gateway-error');

const client = new MercadoPagoConfig({
  accessToken: config.mp.accessToken || 'TEST-placeholder',
  options: { timeout: 10000 },
});

const paymentSDK = new Payment(client);

function expiresIn30Min() {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  return d.toISOString();
}

class PaymentService {
  async createPixPayment({ idempotencyKey, amountCents, email, description }) {
    try {
      const result = await paymentSDK.create({
        requestOptions: { idempotencyKey },
        body: {
          transaction_amount: amountCents / 100,
          description,
          payment_method_id: 'pix',
          date_of_expiration: expiresIn30Min(),
          payer: { email },
        },
      });

      const t = result.point_of_interaction?.transaction_data || {};
      return {
        mpPaymentId: String(result.id),
        status: result.status,
        qrCodeBase64: t.qr_code_base64,
        copyPaste: t.qr_code,
        expiresAt: expiresIn30Min(),
      };
    } catch (err) {
      logger.error('payment.pix_error', { error: err.message, stack: err.stack });
      throw wrapMpError(err, 'Pix');
    }
  }

  async createCardPayment({ idempotencyKey, amountCents, cardToken, email, description, installments = 1 }) {
    try {
      const result = await paymentSDK.create({
        requestOptions: { idempotencyKey },
        body: {
          transaction_amount: amountCents / 100,
          description,
          token: cardToken,
          installments,
          payer: { email },
        },
      });
      return {
        mpPaymentId: String(result.id),
        status: result.status,
        detail: result.status_detail,
      };
    } catch (err) {
      logger.error('payment.card_error', { error: err.message });
      throw wrapMpError(err, 'cartao');
    }
  }

  async getPayment(mpPaymentId) {
    try {
      return await paymentSDK.get({ id: Number(mpPaymentId) });
    } catch (err) {
      logger.error('payment.get_error', { error: err.message, mpPaymentId });
      throw wrapMpError(err, 'consulta de pagamento');
    }
  }

  /**
   * Valida assinatura HMAC do webhook Mercado Pago.
   * Header esperado: x-signature: ts=<timestamp>,v1=<hmac>
   * Manifesto assinado: "id:<data.id>;ts:<ts>;"
   */
  verifyWebhookSignature(req) {
    const xSignature = req.headers['x-signature'] || req.headers['x-signature'.toLowerCase()];
    const dataId = req.body?.data?.id || req.query['data.id'] || req.query?.id;

    if (!xSignature || !dataId) {
      return { valid: false, reason: 'missing_headers' };
    }

    const tsPart = xSignature.split(',').find(p => p.startsWith('ts='));
    const v1Part = xSignature.split(',').find(p => p.startsWith('v1='));
    const ts = tsPart?.slice(3);
    const hash = v1Part?.slice(3);

    if (!ts || !hash) return { valid: false, reason: 'malformed_signature' };

    const tsNum = parseInt(ts, 10);
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - tsNum) > 5 * 60) {
      return { valid: false, reason: 'replay_attack' };
    }

    const manifest = `id:${dataId};ts:${ts};`;
    const expectedHash = crypto
      .createHmac('sha256', config.mp.webhookSecret)
      .update(manifest)
      .digest('hex');

    try {
      const a = Buffer.from(hash);
      const b = Buffer.from(expectedHash);
      if (a.length !== b.length) return { valid: false, reason: 'hmac_mismatch' };
      const ok = crypto.timingSafeEqual(a, b);
      return { valid: ok, reason: ok ? null : 'hmac_mismatch' };
    } catch {
      return { valid: false, reason: 'hmac_mismatch' };
    }
  }
}

module.exports = new PaymentService();
module.exports.PaymentService = PaymentService;

businessLog.info('payment.service.ready');