(function () {
  const cfg = window.ACCAD_TRACE_PRO;
  async function request(action, payload = {}, method = 'POST') {
    if (action !== 'auth.login' && window.ACCAD_AUTH_READY) await window.ACCAD_AUTH_READY;
    if (!cfg.apiUrl) throw new Error('URL de l’API non configurée. Renseignez-la dans pwa/shared/config.js.');
    const session = window.ACCAD_SESSION;
    const authenticatedPayload = action !== 'auth.login' && session
      ? { ...payload, ID_AGENT: session.id, CODE: session.code }
      : payload;
    const scopedPayload = action === 'sync' && window.ACCAD_SITE?.serviceId
      ? { ...authenticatedPayload, serviceId: window.ACCAD_SITE.serviceId }
      : authenticatedPayload;
    const query = new URLSearchParams({ action, ...Object.fromEntries(Object.entries(scopedPayload).filter(([k, v]) => ['string','number','boolean'].includes(typeof v))) });
    const url = method === 'GET' ? `${cfg.apiUrl}?${query}` : cfg.apiUrl;
    // text/plain évite le preflight CORS qu'Apps Script ne traite pas ; le
    // contenu reste un JSON et est lu normalement par doPost(e).
    const options = method === 'GET' ? {} : { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...authenticatedPayload }) };
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error || 'Réponse API invalide');
    return data;
  }
  window.ACCAD_API = { request };
})();
