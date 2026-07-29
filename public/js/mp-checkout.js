(function () {
  var form = document.getElementById('checkout-form');
  if (!form) return;

  var PUBLIC_KEY = window.MP_PUBLIC_KEY;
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

  function buildPayload(extra) {
    return Object.assign({
      productId: PRODUCT && PRODUCT.id,
      name: document.getElementById('ck-name').value.trim(),
      email: document.getElementById('ck-email').value.trim(),
      idempotencyKey: uuid(),
    }, extra || {});
  }

  async function payPix() {
    var payload = buildPayload();
    submitBtn.disabled = true;
    clearError();
    try {
      var res = await fetch('/api/pix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': payload.idempotencyKey },
        body: JSON.stringify(payload),
      });
      var data = await res.json();
      if (!res.ok) {
        showError(data.error === 'ValidationError' ? 'Dados invalidos. Confira email e nome.' : (data.error || 'Erro ao gerar Pix.'));
        submitBtn.disabled = false;
        return;
      }
      showPix(data);
    } catch (e) {
      showError('Falha de rede. Tente novamente.');
      submitBtn.disabled = false;
    }
  }

  function showPix(data) {
    document.getElementById('checkout-result').classList.remove('hidden');
    document.getElementById('pix-result').classList.remove('hidden');
    submitBtn.classList.add('hidden');
    var img = document.getElementById('pix-qr');
    img.src = 'data:image/png;base64,' + data.qrCodeBase64;
    var copyInput = document.getElementById('pix-copy');
    copyInput.value = data.copyPaste;
    document.getElementById('pix-expires').textContent = 'Expira em 30 minutos. O ebook chega por email apos o pagamento.';
    var copyBtn = document.getElementById('pix-copy-btn');
    copyBtn.onclick = function () {
      copyInput.select();
      document.execCommand && document.execCommand('copy');
    };
  }

  async function payCard() {
    var payload = buildPayload();
    submitBtn.disabled = true;
    clearError();
    try {
      var mp = new MercadoPago(PUBLIC_KEY, { locale: 'pt-BR' });
      var cardToken;
      try {
        var tokenRes = await mp.createCardToken({
          cardNumber: document.getElementById('cardNumber').value.replace(/\s/g, ''),
          cardholderName: document.getElementById('cardholderName').value,
          cardExpirationMonth: document.getElementById('expirationDate').value.split('/')[0],
          cardExpirationYear: '20' + document.getElementById('expirationDate').value.split('/')[1],
          securityCode: document.getElementById('securityCode').value,
          identificationType: 'CPF',
          identificationNumber: '00000000000', // demo; em produco capture do cliente
        });
        cardToken = tokenRes.id;
      } catch (e) {
        showError('Cartao invalido: ' + (e.message || 'verifique os dados.'));
        submitBtn.disabled = false;
        return;
      }

      var res = await fetch('/api/card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': payload.idempotencyKey },
        body: JSON.stringify(Object.assign(payload, { cardToken: cardToken, installments: 1 })),
      });
      var data = await res.json();
      if (!res.ok || (data.status && data.status !== 'approved')) {
        showError(data.detail || data.error || 'Pagamento recusado.');
        submitBtn.disabled = false;
        return;
      }
      showCardSuccess(payload);
    } catch (e) {
      showError('Falha de rede. Tente novamente.');
      submitBtn.disabled = false;
    }
  }

  function showCardSuccess(payload) {
    document.getElementById('checkout-result').classList.remove('hidden');
    document.getElementById('card-success').classList.remove('hidden');
    submitBtn.classList.add('hidden');
    var link = document.getElementById('obrigado-link');
    link && (link.href = '/obrigado/' + (window.__lastOrderId || ''));
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var method = window.__checkout && window.__checkout.getMethod();
    if (method === 'pix') payPix();
    else payCard();
  });
})();