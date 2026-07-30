(function () {
  var form = document.getElementById('checkout-form');
  if (!form) return;

  var PRODUCT = window.PRODUCT || {};
  var submitBtn = document.getElementById('checkout-submit');
  var errorBox = document.getElementById('checkout-error');

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }
  function clearError() { errorBox.classList.add('hidden'); errorBox.textContent = ''; }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  /**
   * Checkout Pro (redirect) — funciona em sandbox e producao.
   * Em sandbox usa sandbox_init_point do Mercado Pago.
   */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = {
      productId: PRODUCT && PRODUCT.id,
      name: document.getElementById('ck-name').value.trim(),
      email: document.getElementById('ck-email').value.trim(),
      idempotencyKey: uuid(),
    };

    if (payload.name.length < 2) {
      showError('Informe seu nome.');
      return;
    }
    if (!payload.email || payload.email.indexOf('@') === -1) {
      showError('Informe um email valido.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Redirecionando...';
    clearError();

    fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok) {
          showError(res.data.message || res.data.error || 'Erro ao criar checkout.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Ir para pagamento (sandbox)';
          return;
        }
        // Redireciona para o checkout do Mercado Pago (sandbox ou producao)
        window.location.href = res.data.checkoutUrl;
      })
      .catch(function () {
        showError('Falha de rede. Tente novamente.');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Ir para pagamento (sandbox)';
      });
  });
})();