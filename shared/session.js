/*
 * Porte de connexion. Le corps de page déclare son rôle :
 *   <body data-app="payment" data-service="617B001">    paiement (site fixé)
 *   <body data-app="verification" data-location="CINQ"> vérification (lieu fixé)
 *   <body data-app="dashboard">                          réservé aux comptes ADM
 * ACCAD_AUTH_READY est résolu avec la session une fois l'agent connecté.
 */
(function () {
  'use strict';
  const body = document.body, main = document.querySelector('main'), api = window.ACCAD_API, esc = window.escapeHtml;
  let resolveReady;
  window.ACCAD_AUTH_READY = new Promise(resolve => { resolveReady = resolve; });
  if (!body.dataset.app || !main) { resolveReady(null); return; }

  // Le dashboard intégré au logiciel local est une interface de supervision
  // déjà ouverte par le logiciel : il ne doit pas demander une connexion PWA.
  if (body.dataset.app === 'dashboard' && window.location.pathname.startsWith('/pwa/')) {
    main.hidden = false;
    const localAdmin = { token: '', offline: true, role: 'ADMIN', expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(), agent: { ID_AGENT: 'LOG', NOM: 'Supervision locale', STATUT: 'ACTIF' }, services: [] };
    window.ACCAD_SESSION = localAdmin;
    resolveReady(localAdmin);
    return;
  }

  const adminOnly = body.dataset.app === 'dashboard';
  const preAuthVerification = body.dataset.app === 'verification';
  const scope = body.dataset.service || body.dataset.location || '';
  // La vérification et la synchronisation sont possibles sans connexion.
  // La connexion reste toutefois disponible sur demande, sans afficher le
  // formulaire au-dessus du scanner par défaut.
  main.hidden = !preAuthVerification;

  const gate = document.createElement('section');
  gate.className = 'panel auth-gate';
  gate.innerHTML = '<div class="auth-card"><h1>Connexion</h1>' +
    '<p class="muted">Identifiez-vous pour utiliser cet espace ACCAD TRACE PRO.</p>' +
    '<form id="auth-form" autocomplete="off"><label class="field">ID agent<input name="agentId" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>' +
    '<label class="field">Code agent<input name="agentCode" type="password" inputmode="numeric" autocomplete="off" required></label>' +
    '<button>Se connecter</button><div data-auth-status></div></form></div>';
  gate.hidden = preAuthVerification;
  main.parentNode.insertBefore(gate, main);
  const authStatus = gate.querySelector('[data-auth-status]');

  let loginToggle = null;
  if (preAuthVerification) {
    loginToggle = document.createElement('button');
    loginToggle.type = 'button';
    loginToggle.className = 'secondary auth-toggle';
    loginToggle.textContent = 'Se connecter';
    loginToggle.addEventListener('click', () => {
      gate.hidden = !gate.hidden;
      loginToggle.textContent = gate.hidden ? 'Se connecter' : 'Fermer la connexion';
      if (!gate.hidden) gate.querySelector('[name="agentId"]')?.focus();
    });
    (document.querySelector('.top') || main).appendChild(loginToggle);
  }

  function showError(message) { authStatus.className = 'notice error'; authStatus.textContent = message; }

  function localSession(agent, serviceScope) {
    const id = String(agent.ID_AGENT || '').trim().toUpperCase();
    const scopeValue = String(serviceScope || '').toUpperCase();
    return { token: '', offline: true, expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
      agent: { ID_AGENT: id, NOM: agent.NOM || id, TELEPHONE: agent.TELEPHONE || '', STATUT: agent.STATUT || 'ACTIF' },
      _cachedCode: String(agent.CODE || ''),
      role: /^ADM/i.test(id) ? 'ADMIN' : 'AGENT', services: agent.services || [], offlineScope: scopeValue };
  }

  async function tryOfflineLogin(id, code) {
    if (!window.ACCAD_OFFLINE || !id || !code) return null;
    const cached = await window.ACCAD_OFFLINE.getAgent(scope, id).catch(() => null);
    if (!cached || String(cached.STATUT || '').toUpperCase() !== 'ACTIF') return null;
    if (String(cached.CODE || '') !== String(code)) return null;
    return localSession(cached, scope);
  }

  function enter(session) {
    if (adminOnly && session.role !== 'ADMIN') {
      api.session.clear();
      showError('Le dashboard est réservé aux comptes administrateurs (ADM).');
      return false;
    }
    window.ACCAD_SESSION = session;
    const top = document.querySelector('.top, .dashboard-topbar');
    const host = body.dataset.app === 'dashboard' ? document.querySelector('.sidebar-footer') : top;
    if (host && !host.querySelector('.session-bar')) {
      const bar = document.createElement('span');
      bar.className = 'session-bar';
      bar.innerHTML = '<b>' + esc(session.agent.NOM || session.agent.ID_AGENT) + '</b> · ' + esc(session.agent.ID_AGENT) +
        ' <button type="button" class="link-button">Déconnexion</button>';
      bar.querySelector('button').addEventListener('click', () => { api.session.clear(); location.reload(); });
      host.appendChild(bar);
    }
    gate.remove();
    main.hidden = false;
    resolveReady(session);
    window.dispatchEvent(new CustomEvent('accad:session-ready', { detail: session }));
    return true;
  }

  gate.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('button');
    authStatus.className = 'notice'; authStatus.textContent = 'Connexion…'; button.disabled = true;
    try {
      const id = form.elements.agentId.value.trim(), code = form.elements.agentCode.value.trim();
      let session;
      if (navigator.onLine === false) {
        session = await tryOfflineLogin(id, code);
        if (!session) throw new Error('Identifiant ou code absent du cache local. Synchronisez d’abord lorsque le réseau est disponible.');
      } else {
        // En ligne, on confirme l’identifiant avec le serveur puis on conserve
        // dans le cache les comptes autorisés pour les prochaines connexions hors ligne.
        const result = await api.request('auth.login', { ID_AGENT: id, CODE: code, ID_SERVICE: scope });
        session = { token: result.session.token, expiresAt: result.session.expiresAt, agent: result.agent, role: result.role, services: result.services, offline: false, offlineScope: scope };
        if (window.ACCAD_OFFLINE) await window.ACCAD_OFFLINE.saveAgents(scope, [{ ...result.agent, CODE: code, services: result.services, STATUT: result.agent.STATUT || 'ACTIF' }]).catch(() => {});
      }
      api.session.set(session);
      form.elements.agentCode.value = '';
      authStatus.textContent = '';
      enter(session);
    } catch (error) {
      showError(error.message);
    } finally {
      button.disabled = false;
    }
  });

  // Une session expirée en cours d'utilisation ramène à l'écran de connexion.
  window.addEventListener('accad:session-expired', () => location.reload());

  // Une synchronisation peut révéler un changement d'identifiant, de code,
  // de statut ou d'affectation. Les opérations déjà en attente restent dans
  // IndexedDB, mais l'accès à cette PWA est immédiatement fermé.
  window.addEventListener('accad:sync-success', event => {
    const current = api.session.get(), list = (event.detail || {}).offlineAgents || [];
    if (!current || !list.length) return;
    const found = list.find(a => String(a.ID_AGENT || '').toUpperCase() === String(current.agent.ID_AGENT || '').toUpperCase());
    // Une session en ligne est déjà validée par le serveur pendant sync.
    // La validation locale de l'affectation et du code ne s'applique qu'à
    // une session hors ligne ; sinon certains services légitimes étaient
    // déconnectés juste après une synchronisation réussie.
    if (current.offline) {
      const assigned = found && Array.isArray(found.services) ? found.services.some(s => String(s.ID_SERVICE || s).toUpperCase() === String(scope || '').toUpperCase()) : true;
      if (!found || String(found.STATUT || '').toUpperCase() !== 'ACTIF' || !assigned ||
          (current._cachedCode && String(found.CODE || '') !== String(current._cachedCode))) {
        api.session.clear();
        window.dispatchEvent(new CustomEvent('accad:credentials-changed'));
        location.reload();
      }
    }
  });

  const saved = api.session.get();
  if (saved) enter(saved);
  else if (preAuthVerification) resolveReady(null);
})();
