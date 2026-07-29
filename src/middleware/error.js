const { logger } = require('../logger');

function notFoundHandler(req, res) {
  if (req.method === 'GET' && req.accepts('html')) {
    return res.status(404).render('error', {
      title: 'Pagina nao encontrada',
      statusCode: 404,
      message: 'A pagina que voce procura nao existe ou foi movida.',
      requestId: req.id,
    });
  }
  res.status(404).json({ error: 'not_found', path: req.path });
}

// eslint-disable-next-line no-unused-vars
function errorMiddleware(err, req, res, next) {
  const status = err.status || 500;
  const level = err.isOperational ? 'warn' : 'error';

  logger[level]('app.error', {
    requestId: req.id,
    error: err.message,
    stack: status >= 500 ? err.stack : undefined,
    cause: err.cause,
    path: req.path,
    method: req.method,
    status,
  });

  // Erro de validacao Zod
  if (err.isZodError) {
    return res.status(422).json({
      error: 'ValidationError',
      details: err.issues || err.errors,
    });
  }

  // Erro operacional de gateway (MP) — mensagem amigavel, nao vaza stack
  if (err.isOperational && err.name === 'GatewayError') {
    if (req.method === 'GET' && req.accepts('html')) {
      return res.status(status).render('error', {
        title: 'Pagamento indisponivel',
        statusCode: status,
        message: err.message,
        requestId: req.id,
      });
    }
    return res.status(status).json({
      error: 'gateway_error',
      message: err.message,
      requestId: req.id,
    });
  }

  // 500 em request HTML -> pagina generica sem vazar detalhes
  if (req.method === 'GET' && req.accepts('html') && status >= 500) {
    return res.status(status).render('error', {
      title: 'Erro interno',
      statusCode: status,
      message: 'Algo deu errado. Tente novamente em instantes.',
      requestId: req.id,
    });
  }

  res.status(status).json(
    status >= 500
      ? { error: 'internal_error', requestId: req.id }
      : { error: err.message || 'error' }
  );
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = { errorMiddleware, notFoundHandler, HttpError };