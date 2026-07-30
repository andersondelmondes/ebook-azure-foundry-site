(function () {
  var overlay = document.getElementById('checkout-overlay');
  var modal = document.getElementById('checkout-modal');
  var openBtns = document.querySelectorAll('[data-open-checkout]');
  var closeBtn = document.getElementById('checkout-close');

  function open() {
    overlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function close() {
    overlay.classList.add('hidden');
    document.body.style.overflow = '';
    resetResult();
  }

  function resetResult() {
    var err = document.getElementById('checkout-error');
    if (err) err.classList.add('hidden');
    var submit = document.getElementById('checkout-submit');
    if (submit) {
      submit.disabled = false;
      var isSandbox = window.MP_PUBLIC_KEY && window.MP_PUBLIC_KEY.indexOf('APP_USR-') === 0;
      submit.textContent = isSandbox ? 'Ir para pagamento (sandbox)' : 'Pagar R$ 29,90';
    }
  }

  openBtns.forEach(function (b) { b.addEventListener('click', open); });
  closeBtn && closeBtn.addEventListener('click', close);
  overlay && overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  // Em sandbox (APP_USR-): esconde escolha de metodo, mostra cartoes de teste
  var isSandbox = window.MP_PUBLIC_KEY && window.MP_PUBLIC_KEY.indexOf('APP_USR-') === 0;
  var payMethods = document.querySelector('#checkout-form .grid.grid-cols-2');
  var cardFields = document.getElementById('card-fields');
  var notice = document.getElementById('sandbox-notice');
  var submit = document.getElementById('checkout-submit');

  if (isSandbox) {
    if (payMethods) payMethods.classList.add('hidden');
    if (cardFields) cardFields.classList.add('hidden');
    if (notice) notice.classList.remove('hidden');
    if (submit) submit.textContent = 'Ir para pagamento (sandbox)';
  } else {
    if (notice) notice.classList.add('hidden');
    if (cardFields) cardFields.classList.add('hidden');
    if (payMethods) {
      var pixBtn = document.getElementById('pay-pix');
      var cardBtn = document.getElementById('pay-card');
      if (pixBtn) pixBtn.addEventListener('click', function () {
        currentMethod = 'pix';
        pixBtn.classList.add('border-brand-green', 'bg-brand-green/10');
        cardBtn.classList.remove('border-brand-green', 'bg-brand-green/10');
        if (cardFields) cardFields.classList.add('hidden');
      });
      if (cardBtn) cardBtn.addEventListener('click', function () {
        currentMethod = 'card';
        cardBtn.classList.add('border-brand-green', 'bg-brand-green/10');
        pixBtn.classList.remove('border-brand-green', 'bg-brand-green/10');
        if (cardFields) cardFields.classList.remove('hidden');
      });
    }
  }

  var currentMethod = 'pix';
  window.__checkout = {
    open: open,
    close: close,
    getMethod: function () { return currentMethod; },
    isSandbox: isSandbox,
  };
})();