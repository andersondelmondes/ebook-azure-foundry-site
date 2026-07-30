/**
 * Erro de integracao com gateway de pagamento (Mercado Pago).
 * Carrega status HTTP a ser retornado ao cliente + causa raiz.
 */
class GatewayError extends Error {
  constructor(message, { status = 502, cause = null, mpStatus = null } = {}) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
    this.cause = cause;
    this.mpStatus = mpStatus;
    this.isOperational = true;
  }
}

/**
 * Traduz um erro do SDK do Mercado Pago em GatewayError com mensagem amigavel.
 */
function wrapMpError(err, context = 'pagamento') {
  const msg = err?.message || String(err);
  const cause = err?.cause?.message || null;

  // Credenciais invalidas / nao autorizadas
  if (/unauthorized|invalid access token|forbidden/i.test(msg)) {
    return new GatewayError(
      'Credenciais do Mercado Pago invalidas ou nao autorizadas. Verifique MP_ACCESS_TOKEN no .env (sandbox comeca com TEST-).',
      { status: 502, cause: cause || msg }
    );
  }

  // Timeout
  if (/timeout|etimedout/i.test(msg)) {
    return new GatewayError('Tempo excedido ao falar com o Mercado Pago. Tente novamente.', {
      status: 504,
      cause: msg,
    });
  }

  // Conexao
  if (/econnrefused|enotfound|network/i.test(msg)) {
    return new GatewayError('Falha de rede ao contactar Mercado Pago.', {
      status: 502,
      cause: msg,
    });
  }

  // Erro de validacao do MP
  if (err?.status && err.status >= 400 && err.status < 500) {
    return new GatewayError(`Mercado Pago rejeitou ${context}: ${msg}`, {
      status: 422,
      cause: msg,
      mpStatus: err.status,
    });
  }

  // Outros
  return new GatewayError(`Erro inesperado no gateway de ${context}.`, {
    status: 502,
    cause: msg,
  });
}

module.exports = { GatewayError, wrapMpError };