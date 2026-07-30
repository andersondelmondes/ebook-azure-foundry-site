(function () {
  var overlay = document.getElementById('checkout-overlay');
  var modal = document.getElementById('checkout-modal');
  var openBtns = document.querySelectorAll('[data-open-checkout]');
  var closeBtn = document.getElementById('checkout-close');
  var payPixBtn = document.getElementById('pay-pix');
  var payCardBtn = document.getElementById('pay-card');

  function open() {
    overlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { modal.classList.add('!opacity-100'); }, 10);
  }
  function close() {
    overlay.classList.add('hidden');
    document.body.style.overflow = '';
    resetResult();
  }

  function resetResult() {
    var r = document.getElementById('checkout-result');
    var pix = document.getElementById('pix-result');
    var card = document.getElementById('card-success');
    var err = document.getElementById('checkout-error');
    [r, pix, card].forEach(function (el) { el && el.classList.add('hidden'); });
    err && err.classList.add('hidden');
    var submit = document.getElementById('checkout-submit');
    if (submit) submit.disabled = false;
  }

  openBtns.forEach(function (b) { b.addEventListener('click', open); });
  closeBtn && closeBtn.addEventListener('click', close);
  overlay && overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  var currentMethod = 'pix';
  function selectPix() {
    currentMethod = 'pix';
    payPixBtn.classList.add('border-brand-green', 'bg-brand-green/10');
    payCardBtn.classList.remove('border-brand-green', 'bg-brand-green/10');
    document.getElementById('card-fields').classList.add('hidden');
  }
  function selectCard() {
    currentMethod = 'card';
    payCardBtn.classList.add('border-brand-green', 'bg-brand-green/10');
    payPixBtn.classList.remove('border-brand-green', 'bg-brand-green/10');
    document.getElementById('card-fields').classList.remove('hidden');
  }
  payPixBtn && payPixBtn.addEventListener('click', selectPix);
  payCardBtn && payCardBtn.addEventListener('click', selectCard);

  // Detecta sandbox: se a PUBLIC_KEY comecar com APP_USR-, redireciona para Checkout Pro
  var isSandbox = window.MP_PUBLIC_KEY && window.MP_PUBLIC_KEY.indexOf('APP_USR-') === 0;
  if (isSandbox) {
    // Esconde botoes pix/card — tudo via Checkout Pro redirect
    var payMethods = document.querySelector('#checkout-form .grid.grid-cols-2');
    if (payMethods) payMethods.classList.add('hidden');
    var cardFields = document.getElementById('card-fields');
    if (cardFields) cardFields.classList.add('hidden');
    // Mostra painel de cartoes de teste
    var notice = document.getElementById('sandbox-notice');
    if (notice) notice.classList.remove('hidden');
    // Atualiza texto do botao
    var submit = document.getElementById('checkout-submit');
    if (submit) submit.textContent = 'Ir para pagamento (sandbox)';
    currentMethod = 'checkout-pro';
  } else {
    if (payPixBtn) selectPix();
  }

  window.__checkout = {
    open: open,
    close: close,
    getMethod: function () { return currentMethod; },
    isSandbox: isSandbox,
  };
})();