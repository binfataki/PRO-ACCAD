/*
 * Dépôt de caisse : l'agent déclare la somme remise à l'agent dépôt, qui confirme la réception.
 * Les données viennent de la synchronisation faite par payment.js (événement accad:sync-success).
 */
(function () {
  'use strict';
  const { $, busy, money, escapeHtml: esc } = window.ACCAD_UI;
  const api = window.ACCAD_API;
  const panel = $('#panel-deposit');
  if (!panel) return;
  const service = document.body.dataset.service;
  const STATUS = { EN_ATTENTE: 'En attente', CONFIRME: 'Confirmé' };
  let attempt = null;
  let currentData = {};
  let pendingDepositId = '';

  function param(parameters, key) {
    const row = (parameters || []).find(p => String(p.CLE).toUpperCase() === key);
    return row ? String(row.VALEUR || '').trim() : '';
  }

  function getDepotId(data) {
    if (String(data.agentDepotId || '').trim()) return String(data.agentDepotId).trim();
    const explicit = param(data.parameters, 'AGENT_DEPOT_ID');
    if (explicit) return explicit;
    const serviceIds = new Set((data.services || [])
      .filter(s => String(s.STATUT || '').toUpperCase() === 'ACTIF' &&
        (String(s.TYPE_SERVICE || '').toUpperCase() === 'DEPOT' || String(s.NOM_SERVICE || '').toUpperCase() === 'DEPOT'))
      .map(s => String(s.ID_SERVICE || '').trim()));
    const assignment = (data.affectations || []).find(a => String(a.STATUT || '').toUpperCase() === 'ACTIF' && serviceIds.has(String(a.ID_SERVICE || '').trim()));
    return String(assignment && assignment.ID_AGENT || '').trim();
  }

  function render(data) {
    currentData = data || {};
    const me = String(window.ACCAD_SESSION.agent.ID_AGENT).toUpperCase();
    const depotId = getDepotId(data).toUpperCase();
    const receiver = (data.agents || []).find(a => String(a.ID_AGENT).toUpperCase() === depotId);
    const info = $('#deposit-receiver');
    if (!depotId) { info.className = 'notice error'; info.textContent = 'Aucun agent dépôt n’est configuré.'; }
    else {
      info.className = 'notice';
      const balance = (data.agentBalances || []).find(b => String(b.ID_AGENT || '').toUpperCase() === me);
      info.textContent = 'Agent dépôt : ' + depotId + (receiver ? ' · ' + (receiver.NOM || '') + ' · ' + (receiver.TELEPHONE || 'numéro non renseigné') : '') + (balance ? ' · Solde à déposer : ' + money(balance.SOLDE_A_DEPOSER) : '');
    }
    $('#deposit-form').hidden = false;

    const mine = (data.reversements || []).filter(r => String(r.ID_AGENT_EMETTEUR).toUpperCase() === me)
      .sort((a, b) => String(b.DATE).localeCompare(String(a.DATE))).slice(0, 5);
    $('#deposit-list').innerHTML = mine.length
      ? '<h3>Mes derniers dépôts</h3>' + mine.map(r => '<div class="payment-history-row"><div><b>' + money(r.MONTANT) + '</b><small>' +
          esc(new Date(r.DATE).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })) + ' · ' + esc(STATUS[String(r.STATUT).toUpperCase()] || r.STATUT) + '</small></div></div>').join('')
      : '';

    const pending = (data.reversements || []).filter(r => String(r.STATUT).toUpperCase() === 'EN_ATTENTE' &&
      (String(r.ID_AGENT_EMETTEUR).toUpperCase() === me || String(r.ID_AGENT_RECEPTEUR).toUpperCase() === me));
    const confirmBox = $('#deposit-confirm');
    pendingDepositId = pending.length ? String(pending[pending.length - 1].ID_REVERSEMENT || '') : '';
    confirmBox.hidden = !pending.length;
    if (pending.length) {
      const latest = pending[pending.length - 1];
      $('#deposit-pending-summary').textContent = 'Montant à confirmer : ' + money(latest.MONTANT) + ' · dépôt de ' + String(latest.ID_AGENT_EMETTEUR || 'l’agent') + '.';
    }
  }

  $('#deposit-form').addEventListener('submit', async event => {
    event.preventDefault();
    const out = $('#deposit-status'), button = event.currentTarget.querySelector('button');
    const amount = String(Math.trunc(Number(event.currentTarget.depositAmount.value.trim().replace(',', '.'))));
    if (!/^\d{1,7}$/.test(amount) || Number(amount) <= 0) { out.className = 'notice error'; out.textContent = 'Montant invalide. Entrez un montant entier.'; return; }
    const me = String(window.ACCAD_SESSION.agent.ID_AGENT).toUpperCase();
    const balance = (currentData.agentBalances || []).find(b => String(b.ID_AGENT || '').toUpperCase() === me);
    if (balance && Number(amount) > Number(balance.SOLDE_A_DEPOSER || 0)) { out.className = 'notice error'; out.textContent = 'Le montant dépasse votre solde disponible à déposer.'; return; }
    const key = amount;
    if (!attempt || attempt.key !== key) attempt = { key, id: api.newRequestId() };
    try {
      const response = await busy(button, 'Enregistrement…', () => api.request('deposit.create', {
        deposit: { ID_SERVICE: service, SITE: service, MONTANT: amount, REQUEST_ID: attempt.id }
      }));
      attempt = null;
      out.className = 'notice';
      out.textContent = 'Dépôt de ' + money(response.deposit.MONTANT) + ' enregistré pour ' + (response.receiver.NOM || response.receiver.ID_AGENT) + '.';
      event.currentTarget.reset();
      api.request('sync', { serviceId: service }).catch(() => {});
    } catch (error) { out.className = 'notice error'; out.textContent = error.message; }
  });

  $('#confirm-deposit').addEventListener('click', async event => {
    const out = $('#confirm-status'), idInput = $('#deposit-agent-id'), codeInput = $('#deposit-agent-code');
    if (!pendingDepositId) { out.className = 'notice error'; out.textContent = 'Aucun dépôt en attente à confirmer.'; return; }
    if (!idInput.value.trim() || !codeInput.value.trim()) { out.className = 'notice error'; out.textContent = 'L’agent dépôt doit saisir son ID agent et son code.'; return; }
    try {
      await busy(event.currentTarget, 'Confirmation…', () => api.request('deposit.confirm', { deposit: { ID_REVERSEMENT: pendingDepositId, ID_AGENT_RECEPTEUR: idInput.value.trim(), CODE_AGENT_RECEPTEUR: codeInput.value.trim() } }));
      out.className = 'notice'; out.textContent = 'Dépôt confirmé.';
      idInput.value = ''; codeInput.value = '';
      pendingDepositId = '';
      api.request('sync', { serviceId: service }).catch(() => {});
    } catch (error) { out.className = 'notice error'; out.textContent = error.message; }
  });

  window.addEventListener('accad:sync-success', event => { if (window.ACCAD_SESSION) render(event.detail); });
})();
