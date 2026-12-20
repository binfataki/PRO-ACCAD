/*
 * Configuration commune des applications ACCAD TRACE PRO.
 * L'adresse du service Apps Script est publique : ce n'est pas un secret.
 * Les secrets (ADMIN_TOKEN, ACCAD_HMAC_SECRET_V1) restent dans les propriétés du script.
 */
window.ACCAD_TRACE_PRO = Object.freeze({
  product: 'ACCAD TRACE PRO',
   apiUrl: 'https://script.google.com/macros/s/AKfycbw8j9Mq76InU-cUwm27GzMLx47JJaSpg75PyJCuHjdF0BhvJQev8NKzqjla85wUmICJ/exec',
  bureau: '617B · KASINDI',
  syncSeconds: 60,
  requestTimeoutMs: 45000
});
