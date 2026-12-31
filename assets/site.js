/* Opens the section that a link points to and offers copy buttons. */
(function () {
  'use strict';
  function reveal() {
    const id = decodeURIComponent(location.hash.slice(1)), t = id && document.getElementById(id); if (!t) return;
    for (let d = t.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    if (t.matches('details')) t.open = true;
    requestAnimationFrame(() => t.scrollIntoView());
  }
  addEventListener('hashchange', reveal);
  document.addEventListener('click', e => { const a = e.target.closest('a[href*="#"]'); if (a && a.hash && a.hash === location.hash && a.pathname === location.pathname) reveal(); });
  document.addEventListener('DOMContentLoaded', () => {
    reveal();
    document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
      const t = document.getElementById(b.dataset.copy).textContent, old = b.textContent;
      try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Select the text to copy it'; }
      setTimeout(() => { b.textContent = old; }, 1800);
    }));
    document.querySelectorAll('[data-expand]').forEach(b => b.addEventListener('click', () => {
      const all = document.querySelectorAll(b.dataset.expand), o = [...all].some(d => !d.open); all.forEach(d => { d.open = o; }); b.textContent = o ? 'Close all sections' : 'Open all sections';
    }));
  });
})();
