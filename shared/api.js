(function () {
  const cfg = window.ACCAD_TRACE_PRO;
  async function request(action, payload = {}, method = 'POST') {
    if (!cfg.apiUrl) throw new Error('URL de l’API non configurée. Renseignez-la dans pwa/shared/config.js.');
    const scopedPayload = action === 'sync' && window.ACCAD_SITE?.serviceId
      ? { ...payload, serviceId: window.ACCAD_SITE.serviceId }
      : payload;
    const query = new URLSearchParams({ action, ...Object.fromEntries(Object.entries(scopedPayload).filter(([k, v]) => ['string','number','boolean'].includes(typeof v))) });
    const url = method === 'GET' ? `${cfg.apiUrl}?${query}` : cfg.apiUrl;
    const options = method === 'GET' ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...payload }) };
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error || 'Réponse API invalide');
    return data;
  }
  window.ACCAD_API = { request };
})();
