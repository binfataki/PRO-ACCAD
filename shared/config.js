/*
 * Configuration commune des applications ACCAD TRACE PRO.
 * L'adresse du service Apps Script est publique : ce n'est pas un secret.
 * Les secrets (ADMIN_TOKEN, ACCAD_HMAC_SECRET_V1) restent dans les propriétés du script.
 */
window.ACCAD_TRACE_PRO = Object.freeze({
  product: 'ACCAD TRACE PRO',
  apiUrl: /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
    ? '/api/pwa-sync'
    : 'https://script.google.com/macros/s/AKfycbx8ybAUrhIQpX79dpcrLiA_S-vuexxKyvKAy9AXl5RqW0A297qbkup3MMhWbMJ6Ed_V/exec',
  bureau: '617B · KASINDI',
  syncSeconds: 60,
  requestTimeoutMs: 45000
});
