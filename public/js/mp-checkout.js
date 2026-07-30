(function () {
  var form = document.getElementById('checkout-form');
  if (!form) return;

  var PRODUCT = window.PRODUCT || {};
  var IS_SANDBOX = window.MP_SANDBOX === true;
  var submitBtn = document.getElementById('checkout-submit');
  var errorBox = document.getElementById('checkout-error');

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }
  function clearError() { errorBox.classList.add('hidden'); errorBox.textContent = ''; }

  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function buildPayload() {
    return {
      productId: PRODUCT && PRODUCT.id,
      name: document.getElementById('ck-name').value.trim(),
      email: document.getElementById('ck-email').value.trim(),
      cpf: document.getElementById('ck-cpf').value.trim(),
      idempotencyKey: uuid(),
    };
  }

  function validate(payload) {
    if (payload.name.length < 2) { showError('Informe seu nome.'); return false; }
    if (!payload.email || payload.email.indexOf('@') === -1) { showError('Informe um email valido.'); return false; }
    var cpf = payload.cpf.replace(/\D/g, '');
    if (cpf.length !== 11) { showError('Informe um CPF valido.'); return false; }
    clearError();
    return true;
  }

  // ---- Fluxo 1: Checkout Pro (sandbox) ----
  function payCheckoutPro(payload) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Redirecionando...';
    fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok) {
          showError(res.data.message || res.data.error || 'Erro ao criar checkout.');
          resetBtn();
          return;
        }
        window.location.href = res.data.checkoutUrl;
      })
      .catch(function () { showError('Falha de rede.'); resetBtn(); });
  }

  // ---- Fluxo 2: Pix direto (producao) ----
  function payPix(payload) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Gerando Pix...';
    fetch('/api/pix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok) {
          showError(res.data.message || res.data.error || 'Erro ao gerar Pix.');
          resetBtn();
          return;
        }
        showPixResult(res.data);
      })
      .catch(function () { showError('Falha de rede.'); resetBtn(); });
  }

  function showPixResult(data) {
    var result = document.getElementById('checkout-result');
    var pixResult = document.getElementById('pix-result');
    result.classList.remove('hidden');
    pixResult.classList.remove('hidden');
    submitBtn.classList.add('hidden');

    var img = document.getElementById('pix-qr');
    if (data.qrCodeBase64) img.src = 'data:image/png;base64,' + data.qrCodeBase64;

    var copyInput = document.getElementById('pix-copy');
    if (copyInput) copyInput.value = data.copyPaste || '';

    var expires = document.getElementById('pix-expires');
    if (expires) expires.textContent = 'Expira em 30 minutos. O ebook chega por email apos o pagamento.';

    var copyBtn = document.getElementById('pix-copy-btn');
    if (copyBtn) {
      copyBtn.onclick = function () {
        if (copyInput) {
          copyInput.select();
          copyInput.setSelectionRange(0, 99999);
          document.execCommand && document.execCommand('copy');
        }
      };
    }

    // Polling: verifica status do pagamento a cada 5s
    var orderId = data.orderId;
    if (orderId) {
      var attempts = 0;
      var maxAttempts = 60; // 5 min
      var timer = setInterval(function () {
        attempts++;
        fetch('/api/payment/' + orderId + '/status')
          .then(function (r) { return r.json(); })
          .then(function (st) {
            if (st.status === 'approved') {
              clearInterval(timer);
              var cardSuccess = document.getElementById('card-success');
              if (cardSuccess) {
                pixResult.classList.add('hidden');
                cardSuccess.classList.remove('hidden');
                var link = document.getElementById('obrigado-link');
                if (link) link.href = '/obrigado/' + orderId;
              }
            }
            if (attempts >= maxAttempts) clearInterval(timer);
          })
          .catch(function () {});
      }, 5000);
    }
  }

  // ---- Fluxo 3: Cartao direto (producao) ----
  function payCard(payload) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Processando...';

    // Tokeniza cartao com SDK do MP
    if (!window.MercadoPago) {
      showError('SDK do Mercado Pago nao carregou. Recarregue a pagina.');
      resetBtn();
      return;
    }

    var mp = new MercadoPago(window.MP_PUBLIC_KEY, { locale: 'pt-BR' });
    var cardNumber = document.getElementById('cardNumber').value.replace(/\s/g, '');
    var expDate = document.getElementById('expirationDate').value.split('/');
    var cardholderName = document.getElementById('cardholderName').value;
    var securityCode = document.getElementById('securityCode').value;

    var cpfClean = (payload.cpf || '').replace(/\D/g, '');
    mp.createCardToken({
      cardNumber: cardNumber,
      cardholderName: cardholderName,
      cardExpirationMonth: expDate[0],
      cardExpirationYear: '20' + (expDate[1] || ''),
      securityCode: securityCode,
      identificationType: 'CPF',
      identificationNumber: cpfClean,
    })
      .then(function (tokenRes) {
        return fetch('/api/card', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': payload.idempotencyKey },
          body: JSON.stringify(Object.assign(payload, { cardToken: tokenRes.id, installments: 1 })),
        });
      })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok || (res.data.status && res.data.status !== 'approved')) {
          showError(res.data.detail || res.data.message || res.data.error || 'Pagamento recusado.');
          resetBtn();
          return;
        }
        showCardSuccess(res.data.orderId);
      })
      .catch(function (e) {
        showError('Erro: ' + (e.message || 'verifique os dados do cartao.'));
        resetBtn();
      });
  }

  function showCardSuccess(orderId) {
    var result = document.getElementById('checkout-result');
    var cardSuccess = document.getElementById('card-success');
    result.classList.remove('hidden');
    cardSuccess.classList.remove('hidden');
    submitBtn.classList.add('hidden');
    var link = document.getElementById('obrigado-link');
    if (link && orderId) link.href = '/obrigado/' + orderId;
  }

  function resetBtn() {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Pagar R$ 1,00';
  }

  // ---- Submit handler ----
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = buildPayload();
    if (!validate(payload)) return;
    var method = window.__checkout && window.__checkout.getMethod ? window.__checkout.getMethod() : 'pix';
    if (method === 'card') {
      payCard(payload);
    } else {
      payPix(payload);
    }
  });
})();