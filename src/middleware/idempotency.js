const db = require('../database');
const { logger } = require('../logger');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idempotencyMiddleware({ required = true } = {}) {
  return (req, res, next) => {
    const key = req.headers['x-idempotency-key'] || req.body?.idempotencyKey;

    if (!key) {
      if (required) {
        return res.status(400).json({
          error: 'Idempotency-Key required',
          details: 'Header X-Idempotency-Key e obrigatorio',
        });
      }
      const { v4: uuidv4 } = require('uuid');
      req.idempotencyKey = uuidv4();
    } else if (!UUID_RE.test(key)) {
      return res.status(400).json({
        error: 'Invalid Idempotency-Key',
        details: 'Deve ser um UUID v4 valido',
      });
    } else {
      req.idempotencyKey = key;
    }

    const existing = db
      .prepare(
        `SELECT response_status, response_body FROM idempotency_keys
         WHERE key = ? AND expires_at > datetime('now')`
      )
      .get(req.idempotencyKey);

    if (existing) {
      res.setHeader('X-Idempotent-Replay', 'true');
      return res.status(existing.response_status).json(JSON.parse(existing.response_body));
    }

    const originalJson = res.json.bind(res);
    res.json = body => {
      try {
        db.prepare(
          `INSERT OR REPLACE INTO idempotency_keys
           (key, endpoint, order_id, response_status, response_body, expires_at)
           VALUES (?, ?, ?, ?, ?, datetime('now', '+24 hours'))`
        ).run(
          req.idempotencyKey,
          req.path,
          req.body?.orderId || null,
          res.statusCode,
          JSON.stringify(body)
        );
      } catch (err) {
        logger.error('idempotency.cache_error', { error: err.message });
      }
      return originalJson(body);
    };

    next();
  };
}

module.exports = { idempotencyMiddleware };