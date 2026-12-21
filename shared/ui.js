/* Éléments d'interface communs : marque, indicateur de synchronisation, messages, service worker. */
(function () {
  'use strict';
  const cfg = window.ACCAD_TRACE_PRO;
  const $ = (selector, root) => (root || document).querySelector(selector);

  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
  window.escapeHtml = escapeHtml;

  window.setStatus = function (message, isError) {
    const box = $('[data-status]');
    if (!box) return;
    box.textContent = message || '';
    box.className = message ? (isError ? 'notice error' : 'notice') : '';
  };

  /** Désactive un bouton pendant une opération asynchrone, puis le rétablit. */
  async function busy(button, label, task) {
    const original = button.textContent;
    button.disabled = true;
    button.textContent = label;
    try { return await task(); }
    finally { button.disabled = false; button.textContent = original; }
  }

  const money = value => Math.round(Number(value || 0)) + ' USD';
  const todayKey = date => new Date(date).toLocaleDateString('fr-FR');
  window.ACCAD_UI = { $, busy, money, todayKey, escapeHtml };

  document.querySelectorAll('[data-brand]').forEach(element => {
    element.innerHTML = '<img src="../assets/logo.png" alt="ACCAD"><span>ACCAD TRACE PRO<small>' + escapeHtml(cfg.bureau) + '</small></span>';
  });

  const top = $('.top, .dashboard-topbar');
  if (top && !$('.sync-indicator', top)) {
    const indicator = document.createElement('span');
    indicator.className = 'sync-indicator';
    indicator.setAttribute('aria-live', 'polite');
    indicator.textContent = 'Synchronisation : jamais';
    top.appendChild(indicator);
    window.addEventListener('accad:sync-start', () => { indicator.className = 'sync-indicator syncing'; indicator.textContent = 'Synchronisation en cours…'; });
    window.addEventListener('accad:sync-success', () => {
      indicator.className = 'sync-indicator synced';
      indicator.textContent = 'Synchronisé à ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    });
    window.addEventListener('accad:sync-error', event => {
      indicator.className = 'sync-indicator sync-error';
      indicator.textContent = 'Échec de synchronisation';
      indicator.title = event.detail && event.detail.message || '';
    });
  }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then(registration => registration.update()).catch(() => {});
})();
