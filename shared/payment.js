/*
 * Espace de paiement (Amicongo, Jokas, Hors entrepôt, Guichet).
 * Le site est fixé par <body data-service="…">. Le serveur reste seul juge du tarif,
 * du solde, de l'affectation de l'agent et de la signature du reçu.
 */
(function () {
  'use strict';
  const { $, busy, money, todayKey, escapeHtml: esc } = window.ACCAD_UI;
  const api = window.ACCAD_API, cfg = window.ACCAD_TRACE_PRO;
  const service = document.body.dataset.service;
  const label = document.body.dataset.label;
  const SITE_PREFIX = { '617B001': 'AMI', '617B002': 'JOK', '617B000': 'HEX', 'GUICHET': 'GUI' };
  const RECEIPT_OPTIONS = { logoUrl: '../assets/receipt-logo-58mm-compact.png', cssUrls: ['../shared/receipt.css', '../shared/receipt-thermal.css'] };
  const MAX_RESULTS = 20;

  const form = $('#form'), filterInput = $('#e-filter'), results = $('#results'), selection = $('#selection');
  const amountInput = $('#amount'), payButton = $('#pay-btn'), receiptBox = $('#receipt');
  const syncButton = $('#sync-btn'), topBar = document.querySelector('.top');
  if (syncButton && topBar) {
    syncButton.classList.add('top-sync-button');
    syncButton.setAttribute('aria-label', 'Synchroniser les données');
    topBar.appendChild(syncButton);
  }

  let data = { declarations: [], tarifs: [], paiements: [], recus: [], agences: [] };
  let currentPending = null;
  let selected = null;     // déclaration choisie
  let attempt = null;      // { key, id } : identifiant de requête réutilisé tant que l'opération n'a pas abouti

  /* ---------- Tarif et solde (affichage ; le serveur recalcule et décide) ---------- */

  function tariffFor(declaration) {
    const category = String(declaration.CATEGORIE || '').trim().toUpperCase();
    const designation = String(declaration.DESIGNATION || '').trim().toUpperCase();
    const active = data.tarifs.filter(t => String(t.STATUT || '').toUpperCase() !== 'INACTIF');
    const candidates = active.filter(t => String(t.CATEGORIE || '').trim().toUpperCase() === category);
    const found = candidates.find(t => String(t.LIBELLE || '').trim().toUpperCase() === designation) || candidates[0] ||
      active.find(t => String(t.CATEGORIE || '').trim().toUpperCase() === 'DIVERSES');
    const value = Number(String(found && found.MONTANT !== undefined ? found.MONTANT : '').replace(',', '.'));
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function paidCents(declarationId) {
    return data.paiements
      .filter(p => p['ID DECLARATION'] === declarationId && String(p.STATUT || '').toUpperCase() === 'CONFIRME')
      .reduce((sum, p) => sum + Math.round(Number(p.MONTANT || 0) * 100), 0);
  }

  function shortAgency(name) {
    const fullName = String(name || '').trim();
    const found = data.agences.find(agency =>
      String(agency.NOM_AGENCE || '').trim().toUpperCase() === fullName.toUpperCase());
    return String(found && found.NOM_COURT || fullName || '—').trim();
  }

  /* ---------- Recherche de déclaration ---------- */

  function renderResults() {
    if (selected) {
      results.hidden = true;
      return;
    }
    results.hidden = false;
    const query = filterInput.value.replace(/\D/g, '');
    if (!query) {
      results.innerHTML = '<p class="muted">Saisissez les chiffres du numéro E pour afficher les déclarations.</p>';
      return;
    }
    const matches = data.declarations.filter(r => String(r.NUMERO_E || '').replace(/\D/g, '').includes(query));
    if (!matches.length) { results.innerHTML = '<p class="muted">Aucune déclaration correspondante.</p>'; return; }
    const shown = matches.slice(0, MAX_RESULTS);
    results.innerHTML = '<p class="muted results-caption">' + matches.length + ' déclaration(s) correspondante(s)' +
      (matches.length > shown.length ? ' — affinez la recherche' : '') + ' :</p>' +
      shown.map((row, index) => {
        const status = String(row.STATUT_PAIEMENT || 'IMPAYE').toUpperCase();
        const paid = status === 'PAYE';
        return '<button type="button" class="declaration-result' + (paid ? ' already-paid' : '') + '" data-index="' + index + '"' + (paid ? ' disabled' : '') + '>' +
          '<b>E.' + esc(row.NUMERO_E || '—') + '</b><span>' + esc(row.AGENCE || 'Agence inconnue') + ' · ' + esc(row.CATEGORIE || '—') + '</span>' +
          '<small>' + (paid ? 'DÉJÀ PAYÉ' : status === 'PARTIEL' ? 'PAIEMENT PARTIEL' : esc(row['ID DECLARATION'])) + '</small></button>';
      }).join('');
    results.querySelectorAll('[data-index]').forEach(button => button.addEventListener('click', () => select(shown[Number(button.dataset.index)], button)));
  }

  function select(row, button) {
    selected = row;
    results.querySelectorAll('.declaration-result').forEach(item => item.classList.remove('selected'));
    if (button) button.classList.add('selected');
    renderSelection();
  }

  function renderSelection() {
    if (!selected) {
      selection.innerHTML = '';
      results.hidden = false;
      filterInput.disabled = false;
      amountInput.value = '';
      amountInput.disabled = false;
      payButton.disabled = true;
      return;
    }
    results.hidden = true;
    filterInput.disabled = false;
    filterInput.value = String(selected.NUMERO_E || '');
    const tariff = tariffFor(selected), paid = paidCents(selected['ID DECLARATION']) / 100;
    const remaining = tariff === null ? null : Math.max(tariff - paid, 0);
    const fullyPaid = remaining !== null && remaining <= 0;
    const isHomogene = String(selected.CATEGORIE || '').toUpperCase() === 'HOMOGENE';
    selection.innerHTML = '<div class="summary">' +
      '<div><small>N° E</small><b>' + esc(selected.NUMERO_E) + '</b></div>' +
      '<div><small>Catégorie</small><b>' + esc(selected.CATEGORIE || '—') + '</b></div>' +
      '<div><small>Agence</small><b>' + esc(selected.AGENCE || '—') + '</b></div>' +
      '<div><small>Tarif</small><b>' + (tariff === null ? 'non défini' : money(tariff)) + '</b></div>' +
      '<div><small>Déjà payé</small><b>' + money(paid) + '</b></div>' +
      '<div><small>Reste</small><b>' + (remaining === null ? '—' : money(remaining)) + '</b></div></div>' +
      '<p class="hint">' + esc(selected['ID DECLARATION']) + '</p>' +
      (isHomogene ? '<p class="hint"><b>Désignation réelle dans Google Sheets :</b> ' + esc(selected.DESIGNATION || '—') + '</p><label class="field receipt-description-field">Description courte à imprimer<input id="receipt-description" maxlength="80" autocomplete="off" placeholder="Saisissez la description courte" value=""></label>' : '') +
      (fullyPaid ? '<p class="notice">Dossier déjà entièrement payé.</p>' : '') +
      '<button type="button" class="secondary change-declaration">Changer de dossier</button>';
    amountInput.value = fullyPaid ? '' : remaining === null ? '' : Math.round(remaining);
    amountInput.disabled = fullyPaid;
    amountInput.placeholder = fullyPaid ? 'Dossier déjà payé' : tariff === null ? 'Montant obligatoire' : 'Reste à payer';
    payButton.disabled = fullyPaid;
    selection.querySelector('.change-declaration').addEventListener('click', () => {
      selected = null;
      filterInput.value = '';
      renderSelection();
      renderResults();
      filterInput.focus();
    });
  }

  const appPanels = [...document.querySelectorAll('[id^="panel-"]')];
  function activatePanel(id) {
    const target = document.getElementById(id) || document.getElementById('panel-pay');
    appPanels.forEach(panel => { panel.hidden = panel !== target; });
    document.querySelectorAll('[data-goto]').forEach(button => button.classList.toggle('active', button.dataset.goto === target.id));
    if (target) history.replaceState(null, '', '#' + target.id);
  }

  /* ---------- Paiement ---------- */

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!selected) { setStatus('Sélectionnez d’abord une déclaration.', true); return; }
    const amount = String(Math.trunc(Number(amountInput.value.trim().replace(',', '.'))));
    if (!/^\d{1,7}$/.test(amount) || Number(amount) <= 0) { setStatus('Montant invalide. Entrez un montant entier, par exemple 80.', true); return; }
    const isHomogene = String(selected.CATEGORIE || '').toUpperCase() === 'HOMOGENE';
    const receiptDescription = isHomogene ? ($('#receipt-description')?.value || '').trim() : '';
    if (isHomogene && !receiptDescription) { setStatus('Saisissez la description courte à imprimer sur le reçu.', true); return; }
    // Même déclaration + même montant = même opération : un nouvel essai réutilise l'identifiant, donc aucun doublon.
    const key = selected['ID DECLARATION'] + '|' + amount;
    if (!attempt || attempt.key !== key) attempt = { key, id: api.newRequestId() };
    try {
      const declaration = selected, requestId = attempt.id;
      const payload = { 'ID DECLARATION': declaration['ID DECLARATION'], ID_SERVICE: service, MONTANT: Number(amount), DESCRIPTION_RECU: receiptDescription, REQUEST_ID: requestId };
      const receipt = localReceipt(declaration, Number(amount), requestId);
      const payment = { NUMERO_RECU: receipt.numero, 'ID DECLARATION': declaration['ID DECLARATION'], ID_AGENT: window.ACCAD_SESSION.agent.ID_AGENT, ID_SERVICE: service, MONTANT: Number(amount), DATE: new Date().toISOString(), STATUT: 'EN_ATTENTE', __requestId: requestId, __receiptData: receipt };
      // L'opération est d'abord durablement enregistrée sur l'appareil. Le réseau ne bloque donc ni le reçu ni l'historique.
      await window.ACCAD_OFFLINE.enqueue({ id: requestId, createdAt: Date.now(), payload, localPayment: payment });
      currentPending = { requestId, declarationId: declaration['ID DECLARATION'], amount: Number(amount), agent: window.ACCAD_SESSION.agent.ID_AGENT, service };
      data.paiements.push(payment);
      showReceipt(receipt);
      setStatus('Paiement enregistré sur cet appareil. Reçu et historique disponibles immédiatement; synchronisation en arrière-plan.');
      attempt = null; selected = null; filterInput.value = '';
      renderSelection(); renderResults(); renderHistory();
      flushQueue();
    } catch (error) { setStatus(error.message, true); }
  });

  function localReceipt(declaration, amount, requestId) {
    const expected = tariffFor(declaration), paid = paidCents(declaration['ID DECLARATION']) / 100;
    const remaining = expected === null ? '' : Math.max(expected - paid - amount, 0);
    const now = new Date(), stamp = now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    return { numero: 'LOCAL-' + stamp + '-' + requestId.slice(-5).toUpperCase(), idDeclaration: declaration['ID DECLARATION'], numeroE: declaration.NUMERO_E || '', montant: amount,
      categorie: declaration.CATEGORIE || '', description: '', reste: remaining, partiel: expected !== null && remaining > 0, agence: shortAgency(declaration.AGENCE), plaque: '',
      agent: window.ACCAD_SESSION.agent.ID_AGENT, dateHeure: stamp, site: SITE_PREFIX[service] || 'GUI', signature: '', statut: 'EN_ATTENTE' };
  }

  function showReceipt(receipt) {
    receipt = Object.assign({}, receipt, { agence: shortAgency(receipt && receipt.agence) });
    const pending = receipt && receipt.statut === 'EN_ATTENTE';
    receiptBox.innerHTML = '<p class="receipt-preview-label">' + (pending ? 'Aperçu provisoire · en attente de confirmation serveur' : 'Aperçu exact du reçu imprimé · papier 58 mm') + '</p><div class="receipt-print-preview">' + window.AccadReceipt.render(receipt, RECEIPT_OPTIONS) + '</div>' +
      '<div class="actions receipt-actions"><button type="button" id="print-receipt"' + (pending ? ' disabled' : '') + '>' + (pending ? 'Impression après synchronisation' : 'Imprimer le reçu') + '</button></div>';
    const button = $('#print-receipt');
    if (!pending) button.addEventListener('click', () => window.AccadReceipt.print(receipt, RECEIPT_OPTIONS).catch(error => setStatus('Impression impossible : ' + error.message, true)));
    receiptBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    button.focus({ preventScroll: true });
    activatePanel('panel-receipt');
  }

  /* ---------- Historique de l'agent ---------- */

  function receiptFromPayment(payment) {
    if (payment && payment.__receiptData) return payment.__receiptData;
    const declaration = data.declarations.find(r => r['ID DECLARATION'] === payment['ID DECLARATION']) || {};
    const stored = data.recus.find(r => r.NUMERO_RECU === payment.NUMERO_RECU) || {};
    const parsed = window.AccadCore.parsePayload(stored.QR_PAYLOAD || '');
    if (!payment.NUMERO_RECU) return null;
    const dateHeure = parsed.ok ? parsed.fields.T : window.AccadCore.formatTimestamp(new Date(payment.DATE));
    return {
      numero: payment.NUMERO_RECU, idDeclaration: payment['ID DECLARATION'], numeroE: declaration.NUMERO_E || '', montant: parsed.ok ? parsed.fields.M : payment.MONTANT,
      categorie: declaration.CATEGORIE || '', description: stored.DESCRIPTION_RECU || '', agence: shortAgency(declaration.AGENCE), plaque: '', agent: payment.ID_AGENT, dateHeure: dateHeure,
      site: SITE_PREFIX[String(payment.ID_SERVICE || service).toUpperCase()] || 'GUI', signature: parsed.ok ? parsed.S : '', partiel: !parsed.ok, reste: stored.RESTE_RECU || '', statut: 'ACTIF'
    };
  }

  function renderHistory() {
    const me = String(window.ACCAD_SESSION.agent.ID_AGENT).toUpperCase();
    const mine = data.paiements
      .filter(p => ['CONFIRME', 'EN_ATTENTE'].includes(String(p.STATUT || '').toUpperCase()) && String(p.ID_AGENT || '').toUpperCase() === me &&
        (service === 'GUICHET' || String(p.ID_SERVICE || '').toUpperCase() === service))
      .sort((a, b) => String(b.DATE).localeCompare(String(a.DATE)));
    const today = mine.filter(p => todayKey(p.DATE) === todayKey(Date.now()));
    $('#today-total').textContent = money(today.reduce((sum, p) => sum + Number(p.MONTANT || 0), 0));
    $('#today-count').textContent = String(today.length);
    const list = $('#history-list');
    if (!mine.length) { list.innerHTML = '<p class="muted">Aucun paiement enregistré par vous dans cet espace.</p>'; return; }
    const shown = mine.slice(0, 25);
    list.innerHTML = shown.map((p, i) => '<div class="payment-history-row"><div><b>' + esc(p.NUMERO_RECU) + '</b><small>' + esc(p['ID DECLARATION']) + ' · ' +
      esc(new Date(p.DATE).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })) + ' · ' + Math.round(Number(p.MONTANT || 0)) + ' USD</small></div>' +
      '<button type="button" data-i="' + i + '">Voir / imprimer</button></div>').join('');
    list.querySelectorAll('[data-i]').forEach(button => button.addEventListener('click', () => {
      const receipt = receiptFromPayment(shown[Number(button.dataset.i)]);
      if (receipt) showReceipt(receipt); else setStatus('Reçu indisponible : synchronisez puis réessayez.', true);
    }));
  }

  /* ---------- Synchronisation ---------- */

  async function refresh() {
    try {
      const response = await api.request('sync', { serviceId: service });
      data = { declarations: response.declarations || [], tarifs: response.tarifs || [], paiements: response.paiements || [], recus: response.recus || [], agences: response.agences || [] };
      const pending = await window.ACCAD_OFFLINE.pending().catch(() => []);
      const pendingIds = new Set(pending.map(item => item.id));
      data.paiements = data.paiements.filter(p => !p.__requestId || pendingIds.has(p.__requestId));
      pending.forEach(item => { if (item.localPayment && !data.paiements.some(p => p.__requestId === item.id)) data.paiements.push(item.localPayment); });
      await window.ACCAD_OFFLINE.save(service, data);
      if (currentPending) {
        const confirmed = data.paiements.find(p => String(p['ID DECLARATION']) === String(currentPending.declarationId) &&
          String(p.ID_AGENT || '').toUpperCase() === String(currentPending.agent).toUpperCase() &&
          String(p.ID_SERVICE || '').toUpperCase() === String(currentPending.service).toUpperCase() &&
          String(p.STATUT || '').toUpperCase() === 'CONFIRME' && Number(p.MONTANT || 0) === currentPending.amount);
        if (confirmed) { const official = receiptFromPayment(confirmed); if (official) { currentPending = null; showReceipt(official); } }
      }
      renderResults(); renderHistory();
      if (selected) {   // le solde a pu changer
        selected = data.declarations.find(r => r['ID DECLARATION'] === selected['ID DECLARATION']) || selected;
        renderSelection();
      }
      return response;
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  async function flushQueue() {
    await window.ACCAD_OFFLINE.flush(api, service, async (item, response) => {
      const index = data.paiements.findIndex(p => p.__requestId === item.id);
      if (index >= 0) data.paiements[index] = response.payment;
      else if (response.payment) data.paiements.push(response.payment);
      if (response.receiptData) {
        const matched = data.paiements.find(p => p.NUMERO_RECU === response.payment?.NUMERO_RECU);
        if (matched) matched.__receiptData = response.receiptData;
        currentPending = null;
        showReceipt(response.receiptData);
      }
      await window.ACCAD_OFFLINE.save(service, data);
      renderHistory();
      setStatus('Paiement synchronisé en arrière-plan.');
    }, async (item, error) => {
      if (error.code === 'RESEAU') return;
      const index = data.paiements.findIndex(p => p.__requestId === item.id);
      if (index >= 0) data.paiements[index].STATUT = 'ERREUR';
      renderHistory();
      setStatus('Le serveur a refusé le paiement en attente : ' + error.message, true);
    });
  }

  filterInput.addEventListener('input', () => {
    if (selected && filterInput.value.replace(/\D/g, '') !== String(selected.NUMERO_E || '').replace(/\D/g, '')) {
      selected = null;
      renderSelection();
    }
    renderResults();
  });
  $('#sync-btn').addEventListener('click', event => busy(event.currentTarget, 'Synchronisation…', async () => {
    await window.ACCAD_OFFLINE.retryErrors();
    await flushQueue();
    const response = await refresh();
    if (response) setStatus('Synchronisé : ' + data.declarations.length + ' déclaration(s) pour ' + label + '.');
  }));
  document.querySelectorAll('[data-goto]').forEach(button => button.addEventListener('click', () => activatePanel(button.dataset.goto)));
  activatePanel(location.hash.replace('#', '') || 'panel-pay');

  payButton.disabled = true;
  window.ACCAD_AUTH_READY.then(async () => {
    const cached = await window.ACCAD_OFFLINE.load(service).catch(() => null);
    if (cached) { data = cached; }
    const pending = await window.ACCAD_OFFLINE.pending().catch(() => []);
    pending.forEach(item => { if (item.localPayment && !data.paiements.some(p => p.__requestId === item.id)) data.paiements.push(item.localPayment); });
    if (cached || pending.length) { renderResults(); renderHistory(); setStatus('Données locales chargées. Synchronisation en arrière-plan…'); }
    flushQueue();
    refresh();
    setInterval(() => { if (!document.hidden) { flushQueue(); refresh(); } }, cfg.syncSeconds * 1000);
    window.addEventListener('online', () => { flushQueue(); refresh(); });
  });
})();
