(function () {
  function reveal() {
    var els = document.querySelectorAll('.reveal');
    els.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight - 80) el.classList.add('is-visible');
    });
  }
  window.addEventListener('DOMContentLoaded', reveal);
  window.addEventListener('scroll', reveal, { passive: true });
  window.addEventListener('resize', reveal);
})();