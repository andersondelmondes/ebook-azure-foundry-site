const path = require('path');
const crypto = require('crypto');
const winston = require('winston');
const config = require('./config');

const fmtJson = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

const transports = [
  new winston.transports.Console(
    config.isProd
      ? { format: fmtJson }
      : { format: winston.format.combine(winston.format.colorize(), winston.format.simple()) }
  ),
];

if (config.isProd) {
  transports.push(
    new winston.transports.File({
      filename: path.join(config.logsDir, 'app.log'),
      format: fmtJson,
      maxsize: 10 * 1024 * 1024,
      maxFiles: 5,
    }),
    new winston.transports.File({
      filename: path.join(config.logsDir, 'error.log'),
      level: 'error',
      format: fmtJson,
      maxsize: 10 * 1024 * 1024,
      maxFiles: 30,
    })
  );
}

const logger = winston.createLogger({
  level: config.logLevel,
  format: fmtJson,
  defaultMeta: { service: 'ebook-azure-foundry' },
  transports,
  exitOnError: false,
});

const eventHandlers = {
  paymentCreated: data => logger.info('payment.created', data),
  paymentApproved: data => logger.info('payment.approved', data),
  paymentRejected: data => logger.warn('payment.rejected', data),
  emailSent: data => logger.info('email.sent', data),
  emailFailed: data => logger.error('email.failed', data),
  downloadAccessed: data => logger.info('download.accessed', data),
  downloadExpired: data => logger.info('download.expired', data),
  webhookReceived: data => logger.info('webhook.received', data),
  webhookInvalid: data => logger.warn('webhook.invalid', data),
  rateLimitHit: data => logger.warn('ratelimit.hit', data),
  securityAlert: data => logger.error('security.alert', data),
};

const businessLog = {
  info: (event, data = {}) => {
    const fn = eventHandlers[event];
    if (fn) return fn(hashPii(data));
    logger.info(event, hashPii(data));
  },
  warn: (event, data = {}) => logger.warn(event, hashPii(data)),
  error: (event, data = {}) => logger.error(event, hashPii(data)),
};

function hashPii(data) {
  if (!data || typeof data !== 'object') return data;
  const out = { ...data };
  if (out.customerEmail) {
    out.customerEmailHash = crypto.createHash('sha256').update(out.customerEmail).digest('hex').slice(0, 16);
    out.customerEmail = '***';
  }
  if (out.email && !out.customerEmail) {
    out.emailHash = crypto.createHash('sha256').update(out.email).digest('hex').slice(0, 16);
    out.email = '***';
  }
  return out;
}

module.exports = { logger, businessLog };