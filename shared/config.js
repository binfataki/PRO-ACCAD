/*
 * Configuration commune des applications ACCAD TRACE PRO.
 * L'adresse du service Apps Script est publique : ce n'est pas un secret.
 * Les secrets (ADMIN_TOKEN, ACCAD_HMAC_SECRET_V1) restent dans les propriétés du script.
 */
window.ACCAD_TRACE_PRO = Object.freeze({
  product: 'ACCAD TRACE PRO',
   apiUrl: 'https://script.google.com/macros/s/AKfycbypAMg2j0qeo2aG1G28RejkvracYju97vhLaPx09mnXY3hNorI5wZEk8yDsu3EshOzI/exec',
  bureau: '617B · KASINDI',
  syncSeconds: 60,
  requestTimeoutMs: 45000
});
