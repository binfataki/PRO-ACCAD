/* Données métier locales : l'interface reste utilisable pendant la synchronisation. */
(function () {
  'use strict';
  const DB_NAME = 'accad-trace-pro-pwa-v3';
  let dbPromise;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', {keyPath: 'key'});
        if (!db.objectStoreNames.contains('payments')) db.createObjectStore('payments', {keyPath: 'id'});
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', {keyPath: 'id'});
        if (!db.objectStoreNames.contains('agents')) db.createObjectStore('agents', {keyPath: 'key'});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }
  function tx(store, mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode), s = t.objectStore(store), request = fn(s);
      t.oncomplete = () => resolve(request && request.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  // Les caches de vérification et du dashboard sont partagés par site,
  // avant comme après connexion. Sinon un pré-cache `KASINDI|` devenait
  // illisible après connexion sous la clé `KASINDI|AGTxxx`.
  const key = service => {
    const scope = String(service || '').toUpperCase();
    return ['KASINDI', 'CINQ', 'GLOBAL'].includes(scope)
      ? `${scope}|`
      : `${scope}|${String(window.ACCAD_SESSION?.agent?.ID_AGENT || '').toUpperCase()}`;
  };
  const agentKey = (scope, id) => `agent|${String(scope || '').toUpperCase()}|${String(id || '').toUpperCase()}`;
  const snapshot = response => ({
    declarations: response.declarations || [], tarifs: response.tarifs || [], paiements: response.paiements || [],
    recus: response.recus || [], agences: response.agences || [], agents: response.agents || [],
    offlineAgents: response.offlineAgents || [], services: response.services || [],
    affectations: response.affectations || [], parameters: response.parameters || [],
    verifications: response.verifications || [], reversements: response.reversements || [],
    journal: response.journal || [], agentBalances: response.agentBalances || [],
    syncSeq: Number(response.syncSeq || 0), syncedAt: response.syncedAt || '', savedAt: Date.now()
  });
  window.ACCAD_OFFLINE = {
    async load(service) { return tx('snapshots', 'readonly', s => s.get(key(service))); },
    async save(service, response) { const value = snapshot(response); value.key = key(service); await tx('snapshots', 'readwrite', s => s.put(value)); return value; },
    async enqueue(item) { return tx('outbox', 'readwrite', s => s.put(item)); },
    async pending() { return tx('outbox', 'readonly', s => s.getAll()); },
    async retryErrors() { const all = await this.pending(); for (const item of all.filter(x => x.status === 'ERROR')) { item.status = 'PENDING'; item.lastError = ''; await tx('outbox', 'readwrite', s => s.put(item)); } },
    async remove(id) { return tx('outbox', 'readwrite', s => s.delete(id)); },
    async saveAgents(scope, agents, meta) {
      const list = Array.isArray(agents) ? agents : [];
      const now = Date.now();
      for (const agent of list) {
        if (!agent || !agent.ID_AGENT) continue;
        await tx('agents', 'readwrite', s => s.put({ key: agentKey(scope, agent.ID_AGENT), scope: String(scope || '').toUpperCase(), cachedAt: now, meta: meta || {}, agent }));
      }
      return list.length;
    },
    async getAgent(scope, id) {
      const row = await tx('agents', 'readonly', s => s.get(agentKey(scope, id)));
      return row && row.agent ? row.agent : null;
    },
    isRetryable(error) { return ['RESEAU', 'SERVEUR_OCCUPE', 'SESSION_EXPIREE', 'SESSION_INVALIDE'].includes(error && error.code); },
    async flush(api, service, onApplied, onFailed) {
      if (navigator.onLine === false) return;
      const me = String(window.ACCAD_SESSION?.agent?.ID_AGENT || '').toUpperCase();
      // Un agent n'envoie que SES paiements (le serveur les attribue à la session en cours).
      const queue = (await this.pending()).filter(item => item.status !== 'ERROR' &&
        String(item.localPayment?.ID_AGENT || me).toUpperCase() === me).sort((a, b) => a.createdAt - b.createdAt);
      for (const item of queue) {
        let response;
        try {
          const payload = Object.assign({}, item.payload);
          if (!payload.NUMERO_RECU && item.localPayment && item.localPayment.NUMERO_RECU) {
            payload.NUMERO_RECU = item.localPayment.NUMERO_RECU;
          }
          response = await api.request('payment.create', {payment: payload});
        } catch (error) {
          item.status = this.isRetryable(error) ? 'PENDING' : 'ERROR';
          item.lastError = error.message;
          await tx('outbox', 'readwrite', s => s.put(item));
          await onFailed(item, error);
          continue;
        }
        // Hors du try : une erreur d'affichage ne doit jamais remettre un paiement confirmé dans la file.
        await this.remove(item.id);
        await onApplied(item, response);
      }
    }
  };
  // Chaque synchronisation met aussi en cache les comptes autorisés pour ce site.
  // La connexion hors ligne ne dépend donc pas d'un nouvel appel à Google Sheets.
  window.addEventListener('accad:sync-success', event => {
    const scope = document.body.dataset.service || document.body.dataset.location || '';
    const detail = event.detail || {};
    const agents = detail.offlineAgents || detail.agents || [];
    if (scope && agents.length) window.ACCAD_OFFLINE.saveAgents(scope, agents, { syncedAt: detail.syncedAt || new Date().toISOString() }).catch(() => {});
  });
})();
