require('dotenv').config();

const path = require('path');
const express = require('express');
const compression = require('compression');
const helmet = require('helmet');
const morgan = require('morgan');

const config = require('./src/config');
const { state, markShuttingDown } = require('./src/app-state');
const { logger, businessLog } = require('./src/logger');
const { requestIdMiddleware } = require('./src/middleware/request-id');
const { errorMiddleware, notFoundHandler } = require('./src/middleware/error');
const { applyRateLimits } = require('./src/middleware/rate-limit');

require('./src/database'); // initialize schema

const pageRoutes = require('./routes/page');
const paymentRoutes = require('./routes/payment');
const webhookRoutes = require('./routes/webhook');
const healthRoutes = require('./routes/health');

const app = express();

app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// --- Security headers (CSP allows Mercado Pago SDK) ---
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://cdn.tailwindcss.com',
          'https://sdk.mercadopago.com',
          'https://*.mercadopago.com',
          'https://*.mercadopago.com.br',
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
        ],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        connectSrc: [
          "'self'",
          'https://api.mercadopago.com',
          'https://*.mercadopago.com',
          'https://*.mercadopago.com.br',
        ],
        frameSrc: ["'self'", 'https://www.mercadopago.com.br', 'https://*.mercadopago.com'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: config.isProd
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hidePoweredBy: true,
  })
);

app.use(compression());
app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(requestIdMiddleware);

if (config.isProd) {
  app.use(morgan('combined', { stream: { write: m => logger.info('http.access', { raw: m.trim() }) } }));
} else {
  app.use(morgan('dev'));
}

// --- Health antes do rate limit global ---
app.use(healthRoutes);

// --- Rate limits por endpoint ---
applyRateLimits(app);

// --- Public static files ---
app.use(
  '/static',
  express.static(path.join(__dirname, 'public'), {
    maxAge: config.isProd ? '7d' : 0,
    etag: true,
    lastModified: true,
  })
);

// --- Routes ---
app.use('/', pageRoutes);
app.use('/api', paymentRoutes);
app.use('/webhook', webhookRoutes);

// --- 404 + erros ---
app.use(notFoundHandler);
app.use(errorMiddleware);

const server = app.listen(config.port, () => {
  logger.info('app.started', { port: config.port, env: config.env, publicUrl: config.publicUrl });
});

async function gracefulShutdown(signal) {
  logger.info('app.shutdown.start', { signal });
  markShuttingDown();
  server.close(err => {
    if (err) logger.error('app.shutdown.server_close_error', { error: err.message });
    else logger.info('app.shutdown.server_closed');
  });
  const forceExit = setTimeout(() => {
    logger.warn('app.shutdown.force_close');
    process.exit(1);
  }, 25000);
  try {
    const db = require('./src/database');
    db.close();
    logger.info('app.shutdown.db_closed');
  } catch (e) {
    logger.error('app.shutdown.db_error', { error: e.message });
  }
  businessLog.info('app.shutdown.complete');
  clearTimeout(forceExit);
  setTimeout(() => process.exit(0), 1000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('uncaughtException', err => {
  logger.error('app.uncaught_exception', { error: err.message, stack: err.stack });
  gracefulShutdown('uncaughtException');
});
process.on('unhandledRejection', reason => {
  logger.error('app.unhandled_rejection', { reason: String(reason) });
});

module.exports = app;