/*
 * Client de l'API centrale (Apps Script).
 * - Toutes les requêtes sont des POST (rien de sensible dans l'URL).
 * - La session est un jeton émis par auth.login : le code de l'agent n'est jamais conservé.
 * - Les erreurs du serveur sont traduites en messages lisibles.
 */
(function () {
  'use strict';
  const cfg = window.ACCAD_TRACE_PRO;
  const STORAGE_KEY = 'accad_trace_pro_session_v2';

  const MESSAGES = {
    IDENTIFIANTS_INCORRECTS: 'ID agent ou code incorrect.',
    IDENTIFIANTS_REQUIS: 'Saisissez l’ID agent et le code.',
    COMPTE_VERROUILLE: 'Trop de tentatives. Réessayez dans 10 minutes.',
    AGENT_INACTIF: 'Ce compte agent est inactif.',
    SERVICE_NON_AFFECTE: 'Vous n’êtes pas affecté à ce service ou à ce lieu.',
    SESSION_EXPIREE: 'Session expirée. Reconnectez-vous.',
    SESSION_INVALIDE: 'Session invalide. Reconnectez-vous.',
    CONNEXION_REQUISE: 'Connexion requise.',
    ADMIN_REQUIS: 'Action réservée aux comptes administrateurs (ADM).',
    DOSSIER_DEJA_PAYE: 'Ce dossier est déjà entièrement payé.',
    MONTANT_SUPERIEUR_AU_RESTE: 'Le montant dépasse le reste à payer.',
    MONTANT_INVALIDE: 'Montant invalide. Entrez un montant entier.',
    MONTANT_REQUIS: 'Montant obligatoire : aucun tarif ne s’applique à ce dossier.',
    SITE_INCORRECT: 'Cette déclaration ne relève pas de ce site de paiement.',
    DECLARATION_ABSENTE: 'Déclaration absente des données courantes. Synchronisez puis réessayez.',
    DECLARATION_REQUISE: 'Sélectionnez une déclaration.',
    SERVEUR_OCCUPE: 'Serveur occupé. Réessayez dans quelques secondes.',
    ACCAD_HMAC_SECRET_V1_MANQUANT: 'Configuration du serveur incomplète (secret de signature). Prévenez l’administrateur.',
    AGENT_DEPOT_NON_CONFIGURE: 'Aucun agent dépôt n’est configuré.',
    AGENT_DEPOT_IDENTIQUE: 'Vous êtes l’agent dépôt : il n’y a rien à remettre.',
    AGENT_DEPOT_INCONNU: 'L’agent dépôt configuré est introuvable ou inactif.',
    AGENT_DEPOT_REQUIS: 'Seul l’agent dépôt peut confirmer un dépôt.',
    DEPOT_INTROUVABLE: 'Dépôt introuvable.',
    ENTETES_INCOMPATIBLES: 'Le classeur Google Sheets n’a pas la structure attendue. Prévenez l’administrateur.',
    RESEAU: 'Réponse non reçue (connexion ?). Si c’était un paiement ou un dépôt, réessayez : le système évite tout doublon.'
  };

  const session = {
    get() {
      try {
        const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
        if (value && value.expiresAt && Date.parse(value.expiresAt) > Date.now()) return value;
      } catch (_) { /* session illisible : on repart de zéro */ }
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    },
    set(value) { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value)); },
    clear() { sessionStorage.removeItem(STORAGE_KEY); }
  };
  let reauthPromise = null;

  async function ensureOnlineSession() {
    const current = session.get();
    if (!current || !current.offline || navigator.onLine === false || !window.ACCAD_OFFLINE) return;
    if (reauthPromise) return reauthPromise;
    const scope = document.body.dataset.service || document.body.dataset.location || current.offlineScope || '';
    reauthPromise = (async () => {
      const cached = await window.ACCAD_OFFLINE.getAgent(scope, current.agent.ID_AGENT).catch(() => null);
      if (!cached || !cached.CODE) throw Object.assign(new Error('Connexion locale expirée : reconnectez-vous.'), { code: 'SESSION_INVALIDE' });
      try {
        const result = await request('auth.login', { ID_AGENT: current.agent.ID_AGENT, CODE: cached.CODE, ID_SERVICE: scope });
        const fresh = { token: result.session.token, expiresAt: result.session.expiresAt, agent: result.agent, role: result.role, services: result.services, offline: false, offlineScope: scope };
        session.set(fresh); window.ACCAD_SESSION = fresh;
        return fresh;
      } catch (error) {
        session.clear();
        window.dispatchEvent(new CustomEvent('accad:session-expired'));
        throw error;
      } finally { reauthPromise = null; }
    })();
    return reauthPromise;
  }

  function newRequestId() {
    const bytes = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    return 'r' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  function describe(error) {
    return MESSAGES[error.code] || error.message || 'Erreur inattendue.';
  }

  const deltaCollections = {
    DECLARATIONS: ['declarations', 'ID DECLARATION'],
    PAIEMENTS: ['paiements', 'ID_PAIEMENT'],
    RECUS: ['recus', 'NUMERO_RECU'],
    VERIFICATIONS: ['verifications', 'ID_VERIFICATION'],
    REVERSEMENTS: ['reversements', 'ID_REVERSEMENT'],
    JOURNAL: ['journal', 'ID_JOURNAL']
  };

  async function prepareSyncRequest(body) {
    if (body.action !== 'sync' || !window.ACCAD_OFFLINE) return body;
    const scope = document.body.dataset.service || document.body.dataset.location || '';
    const cached = await window.ACCAD_OFFLINE.load(scope).catch(() => null);
    if (cached && Number(cached.syncSeq || 0) > 0) {
      body.delta = true;
      body.syncSeq = Number(cached.syncSeq);
    }
    return body;
  }

  async function mergeSyncResponse(data) {
    if (!data || !data.delta || !window.ACCAD_OFFLINE) return data;
    const scope = document.body.dataset.service || document.body.dataset.location || '';
    const cached = await window.ACCAD_OFFLINE.load(scope).catch(() => null);
    if (!cached) return data;
    const merged = Object.assign({}, cached, {
      syncedAt: data.syncedAt || cached.syncedAt,
      syncSeq: Number(data.syncSeq || cached.syncSeq || 0),
      agents: data.agents || cached.agents || [], offlineAgents: data.offlineAgents || cached.offlineAgents || [],
      services: data.services || cached.services || [], affectations: data.affectations || cached.affectations || [],
      agences: data.agences || cached.agences || [], tarifs: data.tarifs || cached.tarifs || [],
      parameters: data.parameters || cached.parameters || []
    });
    (data.events || []).forEach(event => {
      const definition = deltaCollections[String(event.TYPE || '').toUpperCase()];
      if (!definition) return;
      const [collection, idField] = definition;
      let record;
      try { record = typeof event.PAYLOAD_JSON === 'string' ? JSON.parse(event.PAYLOAD_JSON) : event.PAYLOAD_JSON; } catch (_) { record = null; }
      if (!record) return;
      const id = String(record[idField] || event.RECORD_ID || '');
      if (!id) return;
      const list = Array.isArray(merged[collection]) ? merged[collection].slice() : [];
      const index = list.findIndex(item => String(item[idField] || '') === id);
      if (String(event.ACTION || '').toUpperCase() === 'SUPPRESSION') {
        if (index >= 0) list.splice(index, 1);
      } else if (index >= 0) list[index] = Object.assign({}, list[index], record);
      else list.push(record);
      merged[collection] = list;
    });
    return merged;
  }

  async function request(action, payload) {
    if (action !== 'auth.login') await ensureOnlineSession();
    let body = Object.assign({ action }, payload || {});
    body = await prepareSyncRequest(body);
    const current = session.get();
    if (action === 'sync' && !current) {
      body.PREAUTH_SYNC = true;
      delete body.delta;
      delete body.syncSeq;
    }
    if (action !== 'auth.login' && current) body.SESSION_TOKEN = current.token;
    const announce = action === 'sync';
    if (announce) window.dispatchEvent(new CustomEvent('accad:sync-start'));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.requestTimeoutMs);
    try {
      let data;
      try {
        // text/plain évite le « preflight » CORS, qu'Apps Script ne gère pas.
        const response = await fetch(cfg.apiUrl, {
          method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(body), signal: controller.signal
        });
        data = await response.json();
      } catch (cause) {
        const error = new Error(MESSAGES.RESEAU);
        error.code = 'RESEAU';
        throw error;
      }
      if (!data || data.ok === false) {
        const error = new Error(data && data.error || 'Réponse invalide du serveur.');
        error.code = data && data.code || 'ERREUR';
        error.message = describe(error);
        if (error.code === 'SESSION_EXPIREE' || error.code === 'SESSION_INVALIDE') {
          session.clear();
          window.dispatchEvent(new CustomEvent('accad:session-expired'));
        }
        throw error;
      }
      if (announce) {
        data = await mergeSyncResponse(data);
        if (window.ACCAD_OFFLINE) {
          const scope = document.body.dataset.service || document.body.dataset.location || 'GLOBAL';
          await window.ACCAD_OFFLINE.save(scope, data).catch(() => {});
        }
        window.dispatchEvent(new CustomEvent('accad:sync-success', { detail: data }));
      }
      return data;
    } catch (error) {
      if (announce) window.dispatchEvent(new CustomEvent('accad:sync-error', { detail: { message: error.message } }));
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  window.ACCAD_API = { request, session, newRequestId, describe };
})();
