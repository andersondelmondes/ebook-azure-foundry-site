(function () {
  var overlay = document.getElementById('checkout-overlay');
  var modal = document.getElementById('checkout-modal');
  var openBtns = document.querySelectorAll('[data-open-checkout]');
  var closeBtn = document.getElementById('checkout-close');
  var currentMethod = 'pix';

  function open() {
    overlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function close() {
    overlay.classList.add('hidden');
    document.body.style.overflow = '';
    var err = document.getElementById('checkout-error');
    if (err) err.classList.add('hidden');
    var submit = document.getElementById('checkout-submit');
    if (submit) { submit.disabled = false; submit.textContent = 'Pagar R$ 1,00'; }
  }

  openBtns.forEach(function (b) { b.addEventListener('click', open); });
  closeBtn && closeBtn.addEventListener('click', close);
  overlay && overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  // Toggle Pix / Cartao
  var pixBtn = document.getElementById('pay-pix');
  var cardBtn = document.getElementById('pay-card');
  var cardFields = document.getElementById('card-fields');

  if (pixBtn) pixBtn.addEventListener('click', function () {
    currentMethod = 'pix';
    pixBtn.className = 'rounded-lg border-2 border-brand-green bg-brand-green/10 text-brand-dark font-bold py-3 px-4 hover:bg-brand-green/20 transition';
    cardBtn.className = 'rounded-lg border-2 border-slate-300 text-slate-700 font-bold py-3 px-4 hover:border-brand-green transition';
    if (cardFields) cardFields.classList.add('hidden');
  });

  if (cardBtn) cardBtn.addEventListener('click', function () {
    currentMethod = 'card';
    cardBtn.className = 'rounded-lg border-2 border-brand-green bg-brand-green/10 text-brand-dark font-bold py-3 px-4 hover:bg-brand-green/20 transition';
    pixBtn.className = 'rounded-lg border-2 border-slate-300 text-slate-700 font-bold py-3 px-4 hover:border-brand-green transition';
    if (cardFields) cardFields.classList.remove('hidden');
  });

  window.__checkout = { open: open, close: close, getMethod: function () { return currentMethod; } };
})();
