const rateLimit = require('express-rate-limit');
const config = require('../config');
const { businessLog } = require('../logger');

const standardHeaders = { standardHeaders: true, legacyHeaders: false };

const landingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  ...standardHeaders,
});

const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  keyGenerator: req => `${req.ip}:${req.body?.email || 'anon'}`,
  handler: (req, res) => {
    businessLog.warn('rateLimitHit', { endpoint: req.path, ip: req.ip });
    res.status(429).json({ error: 'too_many_requests', retryAfter: 60 });
  },
  ...standardHeaders,
});

const downloadRegenerateLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 5,
  keyGenerator: req => req.body?.email || req.ip,
  handler: (req, res) => {
    res.status(429).json({ error: 'too_many_requests', retryAfter: 86400 });
  },
  ...standardHeaders,
});

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 1000,
  keyGenerator: req => req.ip,
  ...standardHeaders,
});

const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  ...standardHeaders,
});

function applyRateLimits(app) {
  app.use('/api/pix', checkoutLimiter);
  app.use('/api/card', checkoutLimiter);
  app.use('/api/download/regenerate', downloadRegenerateLimiter);
  app.use('/webhook/mp', webhookLimiter);
  app.use(globalLimiter);
  app.use('/', landingLimiter);
}

module.exports = { applyRateLimits };