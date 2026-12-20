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

  const adminOnly = body.dataset.app === 'dashboard';
  const scope = body.dataset.service || body.dataset.location || '';
  main.hidden = true;

  const gate = document.createElement('section');
  gate.className = 'panel auth-gate';
  gate.innerHTML = '<div class="auth-card"><h1>Connexion</h1>' +
    '<p class="muted">Identifiez-vous pour utiliser cet espace ACCAD TRACE PRO.</p>' +
    '<form id="auth-form"><label class="field">ID agent<input name="agentId" autocomplete="username" autocapitalize="characters" required></label>' +
    '<label class="field">Code agent<input name="agentCode" type="password" inputmode="numeric" autocomplete="current-password" required></label>' +
    '<button>Se connecter</button><div data-auth-status></div></form></div>';
  main.parentNode.insertBefore(gate, main);
  const authStatus = gate.querySelector('[data-auth-status]');

  function showError(message) { authStatus.className = 'notice error'; authStatus.textContent = message; }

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
    return true;
  }

  gate.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('button');
    authStatus.className = 'notice'; authStatus.textContent = 'Connexion…'; button.disabled = true;
    try {
      // Le code n'est envoyé qu'ici, une seule fois ; ensuite seul le jeton de session est conservé.
      const result = await api.request('auth.login', { ID_AGENT: form.elements.agentId.value.trim(), CODE: form.elements.agentCode.value.trim(), ID_SERVICE: scope });
      const session = { token: result.session.token, expiresAt: result.session.expiresAt, agent: result.agent, role: result.role, services: result.services };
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

  const saved = api.session.get();
  if (saved) enter(saved);
})();
