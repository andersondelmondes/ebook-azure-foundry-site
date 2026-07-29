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
  logger.error('app.error', {
    requestId: req.id,
    error: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

  if (err.isZodError) {
    return res.status(422).json({
      error: 'ValidationError',
      details: err.issues || err.errors,
    });
  }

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