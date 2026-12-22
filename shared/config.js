/*
 * Configuration commune des applications ACCAD TRACE PRO.
 * L'adresse du service Apps Script est publique : ce n'est pas un secret.
 * Les secrets (ADMIN_TOKEN, ACCAD_HMAC_SECRET_V1) restent dans les propriétés du script.
 */
window.ACCAD_TRACE_PRO = Object.freeze({
  product: 'ACCAD TRACE PRO',
  apiUrl: window.location.pathname.startsWith('/pwa/')
    ? '/api/pwa-sync'
    : 'https://script.google.com/macros/s/AKfycbzdO2ZahcuNvc6uN5fO1ZDO_I1jtoTMn8fqrGtc5S_IwPG6vkEUsJzSkLhtVCFboa9e/exec',
  bureau: '617B · KASINDI',
  syncSeconds: 60,
  requestTimeoutMs: 45000
});
