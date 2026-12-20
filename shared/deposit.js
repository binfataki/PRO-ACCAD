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
    const isReceiver = depotId && me === depotId;
    $('#deposit-form').hidden = isReceiver;

    const mine = (data.reversements || []).filter(r => String(r.ID_AGENT_EMETTEUR).toUpperCase() === me)
      .sort((a, b) => String(b.DATE).localeCompare(String(a.DATE))).slice(0, 5);
    $('#deposit-list').innerHTML = mine.length
      ? '<h3>Mes derniers dépôts</h3>' + mine.map(r => '<div class="payment-history-row"><div><b>' + money(r.MONTANT) + '</b><small>' +
          esc(new Date(r.DATE).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })) + ' · ' + esc(STATUS[String(r.STATUT).toUpperCase()] || r.STATUT) + '</small></div></div>').join('')
      : '';

    const pending = (data.reversements || []).filter(r => String(r.ID_AGENT_RECEPTEUR).toUpperCase() === me && String(r.STATUT).toUpperCase() === 'EN_ATTENTE');
    const confirmBox = $('#deposit-confirm');
    confirmBox.hidden = !isReceiver;
    if (isReceiver) {
      $('#pending-deposit').innerHTML = '<option value="">' + (pending.length ? 'Choisir un dépôt' : 'Aucun dépôt en attente') + '</option>' +
        pending.map(r => '<option value="' + esc(r.ID_REVERSEMENT) + '">' + esc(r.ID_AGENT_EMETTEUR) + ' · ' + money(r.MONTANT) + ' · ' + esc(r.SITE) + '</option>').join('');
    }
  }

  $('#deposit-form').addEventListener('submit', async event => {
    event.preventDefault();
    const out = $('#deposit-status'), button = event.currentTarget.querySelector('button');
    const amount = String(Math.trunc(Number(event.currentTarget.depositAmount.value.trim().replace(',', '.'))));
    if (!/^\d{1,7}$/.test(amount) || Number(amount) <= 0) { out.className = 'notice error'; out.textContent = 'Montant invalide. Entrez un montant entier.'; return; }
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
    const out = $('#confirm-status'), select = $('#pending-deposit');
    if (!select.value) { out.className = 'notice error'; out.textContent = 'Sélectionnez un dépôt.'; return; }
    try {
      await busy(event.currentTarget, 'Confirmation…', () => api.request('deposit.confirm', { deposit: { ID_REVERSEMENT: select.value } }));
      out.className = 'notice'; out.textContent = 'Dépôt confirmé.';
      api.request('sync', { serviceId: service }).catch(() => {});
    } catch (error) { out.className = 'notice error'; out.textContent = error.message; }
  });

  window.addEventListener('accad:sync-success', event => { if (window.ACCAD_SESSION) render(event.detail); });
})();
