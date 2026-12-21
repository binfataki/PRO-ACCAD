/*
 * Configuration commune des applications ACCAD TRACE PRO.
 * L'adresse du service Apps Script est publique : ce n'est pas un secret.
 * Les secrets (ADMIN_TOKEN, ACCAD_HMAC_SECRET_V1) restent dans les propriétés du script.
 */
window.ACCAD_TRACE_PRO = Object.freeze({
  product: 'ACCAD TRACE PRO',
  apiUrl: window.location.pathname.startsWith('/pwa/')
    ? '/api/pwa-sync'
    : 'https://script.google.com/macros/s/AKfycbxaHAk23Xz4Gz4uc2xolF2g7nLZKUiwKX9bqTl7pfimGxtRK1y8d5hYQxVDy7b9rwNj/exec',
  bureau: '617B · KASINDI',
  syncSeconds: 60,
  requestTimeoutMs: 45000
});
