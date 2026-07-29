const { v4: uuidv4 } = require('uuid');
const { logger } = require('../logger');

function requestIdMiddleware(req, res, next) {
  const id = req.headers['x-request-id'] || `req_${uuidv4()}`;
  req.id = id;
  res.setHeader('X-Request-Id', id);

  const start = Date.now();
  res.on('finish', () => {
    logger.info('http.request', {
      requestId: id,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start,
      ip: req.ip,
    });
  });

  next();
}

module.exports = { requestIdMiddleware };