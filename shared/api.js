(function () {
  const cfg = window.ACCAD_TRACE_PRO;
  const CACHE_KEY = 'accad_trace_pro_sync_cache_v2_' + location.pathname;
  const collections = {
    DECLARATIONS: ['declarations', 'ID DECLARATION'], PAIEMENTS: ['paiements', 'ID_PAIEMENT'],
    RECUS: ['recus', 'NUMERO_RECU'], VERIFICATIONS: ['verifications', 'ID_VERIFICATION'],
    REVERSEMENTS: ['reversements', 'ID_REVERSEMENT'], JOURNAL: ['journal', 'ID_JOURNAL']
  };
  const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (_) { return null; } };
  const writeCache = data => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) {} };
  const prepareDelta = body => {
    if (body.action !== 'sync') return body;
    const cached = readCache();
    if (cached && Number(cached.syncSeq || 0) > 0) return {...body, delta: true, syncSeq: Number(cached.syncSeq)};
    return body;
  };
  const mergeDelta = data => {
    if (!data || !data.delta) return data;
    const cached = readCache();
    if (!cached) return data;
    const merged = {...cached, ...data, syncSeq: Number(data.syncSeq || cached.syncSeq || 0)};
    (data.events || []).forEach(event => {
      const definition = collections[String(event.TYPE || '').toUpperCase()];
      if (!definition) return;
      const [collection, idField] = definition;
      let record; try { record = typeof event.PAYLOAD_JSON === 'string' ? JSON.parse(event.PAYLOAD_JSON) : event.PAYLOAD_JSON; } catch (_) { record = null; }
      if (!record) return;
      const id = String(record[idField] || event.RECORD_ID || ''); if (!id) return;
      const list = Array.isArray(merged[collection]) ? merged[collection].slice() : [];
      const index = list.findIndex(item => String(item[idField] || '') === id);
      if (String(event.ACTION || '').toUpperCase() === 'SUPPRESSION') { if (index >= 0) list.splice(index, 1); }
      else if (index >= 0) list[index] = {...list[index], ...record}; else list.push(record);
      merged[collection] = list;
    });
    return merged;
  };
  async function request(action, payload = {}, method = 'POST') {
    if (action !== 'auth.login' && window.ACCAD_AUTH_READY) await window.ACCAD_AUTH_READY;
    if (!cfg.apiUrl) throw new Error('URL de l’API non configurée. Renseignez-la dans pwa/shared/config.js.');
    const session = window.ACCAD_SESSION;
    const authenticatedPayload = action !== 'auth.login' && session
      ? { ...payload, ID_AGENT: session.id, CODE: session.code }
      : payload;
    let scopedPayload = action === 'sync' && window.ACCAD_SITE?.serviceId
      ? { ...authenticatedPayload, serviceId: window.ACCAD_SITE.serviceId }
      : authenticatedPayload;
    scopedPayload = prepareDelta({action, ...scopedPayload});
    const query = new URLSearchParams({ action, ...Object.fromEntries(Object.entries(scopedPayload).filter(([k, v]) => ['string','number','boolean'].includes(typeof v))) });
    const url = method === 'GET' ? `${cfg.apiUrl}?${query}` : cfg.apiUrl;
    // text/plain évite le preflight CORS qu'Apps Script ne traite pas ; le
    // contenu reste un JSON et est lu normalement par doPost(e).
    const options = method === 'GET' ? {} : { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...authenticatedPayload }) };
    if (action === 'sync') window.dispatchEvent(new CustomEvent('accad:sync-start'));
    try {
      const response = await fetch(url, options);
      const data = await response.json();
      if (!response.ok || data.ok === false) throw new Error(data.error || 'Réponse API invalide');
      if (action === 'sync') { data = mergeDelta(data); writeCache(data); }
      if (action === 'sync') window.dispatchEvent(new CustomEvent('accad:sync-success', {detail: data}));
      return data;
    } catch (error) {
      if (action === 'sync') window.dispatchEvent(new CustomEvent('accad:sync-error', {detail: {message: error.message}}));
      throw error;
    }
  }
  window.ACCAD_API = { request };
})();
