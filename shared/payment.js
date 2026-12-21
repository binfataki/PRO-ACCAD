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
  const RECEIPT_OPTIONS = { logoUrl: '../assets/receipt-logo-58mm-compact.png' };
  const MAX_RESULTS = 20;

  const form = $('#form'), filterInput = $('#e-filter'), openButton = $('#show-open'), paidButton = $('#show-paid'), results = $('#results'), selection = $('#selection');
  const amountInput = $('#amount'), payButton = $('#pay-btn'), receiptBox = $('#receipt');
  const syncButton = $('#sync-btn'), topBar = document.querySelector('.top');
  if (syncButton && topBar) {
    syncButton.classList.add('top-sync-button');
    syncButton.setAttribute('aria-label', 'Synchroniser les données');
    topBar.appendChild(syncButton);
  }
  const appTabs = document.querySelector('.app-tabs');
  if (appTabs && topBar) {
    appTabs.classList.add('topbar-tabs');
    topBar.appendChild(appTabs);
  }

  let data = { declarations: [], tarifs: [], paiements: [], recus: [], agences: [] };
  let shownNumber = '';      // numéro du reçu affiché
  let showSequence = 0;
  let selected = null;     // déclaration choisie
  let attempt = null;      // { key, id } : identifiant de requête réutilisé tant que l'opération n'a pas abouti
  let paymentView = 'OPEN';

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
    const visibleMatches = matches.filter(r => (String(r.STATUT_PAIEMENT || '').toUpperCase() === 'PAYE') === (paymentView === 'PAID'));
    if (!visibleMatches.length) { results.innerHTML = '<p class="muted">Aucune déclaration dans ce groupe.</p>'; return; }
    const shown = visibleMatches.slice(0, MAX_RESULTS);
    results.innerHTML = '<p class="muted results-caption">' + visibleMatches.length + ' déclaration(s) dans ce groupe' +
      (visibleMatches.length > shown.length ? ' — affinez la recherche' : '') + ' :</p>' +
      shown.map((row, index) => {
        const status = String(row.STATUT_PAIEMENT || 'IMPAYE').toUpperCase();
        const paid = status === 'PAYE';
        return '<button type="button" class="declaration-result' + (paid ? ' already-paid' : '') + '" data-index="' + index + '">' +
          '<b>E.' + esc(row.NUMERO_E || '—') + '</b><span>' + esc(row.AGENCE || 'Agence inconnue') + ' · ' + esc(row.CATEGORIE || '—') + '</span>' +
          '<small>' + (paid ? 'DÉJÀ PAYÉ' : status === 'PARTIEL' ? 'PAIEMENT PARTIEL' : esc(row['ID DECLARATION'])) + '</small></button>';
      }).join('');
    results.querySelectorAll('[data-index]').forEach(button => button.addEventListener('click', () => {
      const row = shown[Number(button.dataset.index)];
      if (String(row.STATUT_PAIEMENT || '').toUpperCase() === 'PAYE') openPaidReceipt(row);
      else select(row, button);
    }));
  }

  function openPaidReceipt(declaration) {
    const id = String(declaration['ID DECLARATION'] || '');
    const payment = data.paiements
      .filter(p => String(p['ID DECLARATION'] || '') === id && String(p.STATUT || '').toUpperCase() === 'CONFIRME')
      .sort((a, b) => String(b.DATE || '').localeCompare(String(a.DATE || '')))[0];
    const receipt = receiptFromPayment(payment);
    if (receipt) { showReceipt(receipt); return; }
    setStatus('Reçu non disponible dans le cache pour cette déclaration.', true);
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
      (isHomogene ? '<p class="hint"><b>Désignation réelle dans Google Sheets :</b> ' + esc(selected.DESIGNATION || '—') + '</p><label class="field receipt-description-field">Description courte (exigée par le serveur, non imprimée)<input id="receipt-description" maxlength="80" autocomplete="off" placeholder="Saisissez la description courte" value=""></label>' : '') +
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
    payButton.disabled = true;   // un double appui ne crée pas deux opérations
    try {
      const declaration = selected, requestId = attempt.id;
      const waiting = await window.ACCAD_OFFLINE.pending();
      if (waiting.some(item => item.status !== 'ERROR' && item.payload['ID DECLARATION'] === declaration['ID DECLARATION'])) {
        throw new Error('Un paiement de ce dossier attend déjà la synchronisation. Synchronisez avant d’en saisir un autre.');
      }
      const receipt = localReceipt(declaration, Number(amount), requestId, receiptDescription);
      const payload = { 'ID DECLARATION': declaration['ID DECLARATION'], ID_SERVICE: service, MONTANT: Number(amount), NUMERO_RECU: receipt.numero, DESCRIPTION_RECU: receiptDescription, REQUEST_ID: requestId };
      const payment = { NUMERO_RECU: receipt.numero, 'ID DECLARATION': declaration['ID DECLARATION'], ID_AGENT: window.ACCAD_SESSION.agent.ID_AGENT, ID_SERVICE: service, MONTANT: Number(amount), DATE: new Date().toISOString(), STATUT: 'EN_ATTENTE', __requestId: requestId, __receiptData: receipt };
      // L'opération est d'abord durablement enregistrée sur l'appareil. Le réseau ne bloque donc ni le reçu ni l'historique.
      await window.ACCAD_OFFLINE.enqueue({ id: requestId, createdAt: Date.now(), payload, localPayment: payment });
      data.paiements.push(payment);
      showReceipt(receipt);
      setStatus('Paiement enregistré sur cet appareil. Reçu et historique disponibles immédiatement; synchronisation en arrière-plan.');
      attempt = null; selected = null; filterInput.value = '';
      renderSelection(); renderResults(); renderHistory();
      flushQueue();
    } catch (error) { setStatus(error.message, true); payButton.disabled = false; }
  });

  function localReceipt(declaration, amount, requestId, description) {
    const expected = tariffFor(declaration), paid = paidCents(declaration['ID DECLARATION']) / 100;
    const remaining = expected === null ? '' : Math.max(expected - paid - amount, 0);
    const stamp = window.AccadCore.formatTimestamp(new Date());
    const final = expected !== null && remaining <= 0;
    const receipt = { numero: localReceiptNumber(stamp), idDeclaration: declaration['ID DECLARATION'], numeroE: declaration.NUMERO_E || '', montant: amount,
      categorie: declaration.CATEGORIE || '', description: description || '', reste: remaining, partiel: expected !== null && remaining > 0, agence: shortAgency(declaration.AGENCE), plaque: '',
      agent: window.ACCAD_SESSION.agent.ID_AGENT, dateHeure: stamp, site: SITE_PREFIX[service] || 'GUI', signature: '', statut: 'EN_ATTENTE' };
    if (final) receipt.qrPayload = window.AccadCore.buildPayload({R: receipt.numero, A: receipt.agence, E: receipt.numeroE, D: receipt.idDeclaration, M: receipt.montant, T: receipt.dateHeure, P: 'F'});
    return receipt;
  }

  // Numéro temporaire local conforme au format du QR. Le serveur attribuera
  // le numéro officiel lors de l'envoi de la file hors ligne.
  function localReceiptNumber(stamp) {
    const day = stamp.slice(0, 8), prefix = SITE_PREFIX[service] || 'GUI';
    const key = 'accad_local_receipt_seq_' + prefix + '_' + day;
    let next = Number(localStorage.getItem(key) || 899999) + 1;
    if (!Number.isInteger(next) || next > 999999) next = 900000;
    localStorage.setItem(key, String(next));
    return prefix + '-' + day + '-' + String(next).padStart(6, '0');
  }

  async function showReceipt(receipt) {
    const sequence = ++showSequence;
    shownNumber = receipt.numero;
    const official = window.AccadReceipt.isPrintable(receipt);
    receiptBox.classList.remove('muted');
    receiptBox.innerHTML = '<p class="receipt-preview-label">' + (official ? (receipt.statut === 'EN_ATTENTE' ? 'Reçu local · synchronisation en arrière-plan' : 'Aperçu du reçu imprimé · papier 58 mm') : 'Aperçu du reçu') + '</p><div class="receipt-preview"></div>' +
      '<div class="actions receipt-actions"><button type="button" id="print-receipt">Imprimer le reçu</button></div>';
    const holder = receiptBox.querySelector('.receipt-preview'), button = receiptBox.querySelector('#print-receipt');
    activatePanel('panel-receipt');
    try {
      const canvas = await window.AccadReceipt.show(receipt, holder, RECEIPT_OPTIONS);
      if (sequence !== showSequence) return;
      button.addEventListener('click', () => window.AccadReceipt.print(canvas).catch(error => setStatus('Impression impossible : ' + error.message, true)));
      button.focus({ preventScroll: true });
      receiptBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) { setStatus('Reçu impossible à dessiner : ' + error.message, true); }
  }

  /* ---------- Historique de l'agent ---------- */

  function receiptFromPayment(payment) {
    if (!payment) return null;
    if (payment.__receiptData) return payment.__receiptData;
    const declaration = data.declarations.find(r => r['ID DECLARATION'] === payment['ID DECLARATION']) || {};
    const stored = data.recus.find(r => r.NUMERO_RECU === payment.NUMERO_RECU);
    if (!payment.NUMERO_RECU || !stored) return null;
    const parsed = window.AccadCore.parsePayload(stored.QR_PAYLOAD || '');
    const reste = stored.RESTE_RECU === undefined || stored.RESTE_RECU === null ? '' : stored.RESTE_RECU;
    return {
      numero: payment.NUMERO_RECU, idDeclaration: payment['ID DECLARATION'], numeroE: declaration.NUMERO_E || '',
      montant: parsed.ok ? parsed.fields.M : payment.MONTANT, montantAffiche: payment.MONTANT,
      agence: shortAgency(declaration.AGENCE || stored.AGENCE || ''), categorie: declaration.CATEGORIE || stored.CATEGORIE || '', description: stored.DESCRIPTION_RECU || '',
      agent: payment.ID_AGENT, site: SITE_PREFIX[String(payment.ID_SERVICE || service).toUpperCase()] || 'GUI', dateHeure: parsed.ok ? parsed.fields.T : window.AccadCore.formatTimestamp(new Date(payment.DATE)),
      signature: parsed.ok ? parsed.S : '', qrPayload: parsed.ok ? stored.QR_PAYLOAD : '',
      partiel: !parsed.ok && (reste === '' || Number(reste) > 0), reste: reste, statut: stored.STATUT || 'ACTIF'
    };
  }

  /* Paiements encore dans la file locale, avec leur état réel (en attente ou refusé). */
  function mergePending(pending) {
    pending.forEach(item => {
      if (!item.localPayment || data.paiements.some(p => p.__requestId === item.id)) return;
      const statut = item.status === 'ERROR' ? 'ERREUR' : 'EN_ATTENTE';
      data.paiements.push(Object.assign({}, item.localPayment, { STATUT: statut,
        __receiptData: Object.assign({}, item.localPayment.__receiptData, { statut: statut }) }));
    });
  }

  function renderHistory() {
    const me = String(window.ACCAD_SESSION.agent.ID_AGENT).toUpperCase();
    const mine = data.paiements
      .filter(p => ['CONFIRME', 'EN_ATTENTE', 'ERREUR'].includes(String(p.STATUT || '').toUpperCase()) && String(p.ID_AGENT || '').toUpperCase() === me &&
        (service === 'GUICHET' || String(p.ID_SERVICE || '').toUpperCase() === service))
      .sort((a, b) => String(b.DATE).localeCompare(String(a.DATE)));
    const today = mine.filter(p => String(p.STATUT).toUpperCase() !== 'ERREUR' && todayKey(p.DATE) === todayKey(Date.now()));
    $('#today-total').textContent = money(today.reduce((sum, p) => sum + Number(p.MONTANT || 0), 0));
    $('#today-count').textContent = String(today.length);
    const list = $('#history-list');
    if (!mine.length) { list.innerHTML = '<p class="muted">Aucun paiement enregistré par vous dans cet espace.</p>'; return; }
    const shown = mine.slice(0, 25);
    list.innerHTML = shown.map((p, i) => '<div class="payment-history-row"><div><b>' + esc(p.NUMERO_RECU) + '</b><small>' + esc(p['ID DECLARATION']) + ' · ' +
      esc(new Date(p.DATE).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })) + ' · ' + Math.round(Number(p.MONTANT || 0)) + ' USD' + (p.STATUT === 'EN_ATTENTE' ? ' · EN ATTENTE' : p.STATUT === 'ERREUR' ? ' · REFUSÉ PAR LE SERVEUR' : '') + '</small></div>' +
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
      mergePending(pending);
      await window.ACCAD_OFFLINE.save(service, data);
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

  let flushing = null, flushAgain = false;
  function flushQueue() {
    if (flushing) { flushAgain = true; return flushing; }
    flushing = runFlush().catch(error => setStatus(error.message, true)).then(() => {
      flushing = null;
      if (flushAgain) { flushAgain = false; return flushQueue(); }
    });
    return flushing;
  }

  async function runFlush() {
    await window.ACCAD_OFFLINE.flush(api, service, async (item, response) => {
      const payment = response.payment;
      const official = response.receiptData && Object.assign({}, response.receiptData,
        { montantAffiche: payment && payment.MONTANT, qrPayload: response.qrPayload || '' });
      data.paiements = data.paiements.filter(p => p.__requestId !== item.id && !(payment && p.NUMERO_RECU === payment.NUMERO_RECU));
      if (payment) data.paiements.push(Object.assign({}, payment, official ? { __receiptData: official } : {}));
      await window.ACCAD_OFFLINE.save(service, data);
      renderHistory();
      setStatus('Paiement synchronisé. Reçu officiel disponible.');
      if (official) await showReceipt(official);
    }, async (item, error) => {
      if (window.ACCAD_OFFLINE.isRetryable(error)) return;
      const entry = data.paiements.find(p => p.__requestId === item.id);
      if (entry) {
        entry.STATUT = 'ERREUR';
        if (entry.__receiptData) {
          entry.__receiptData = Object.assign({}, entry.__receiptData, { statut: 'ERREUR' });
          if (shownNumber === entry.__receiptData.numero) showReceipt(entry.__receiptData);
        }
      }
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
  function choosePaymentView(view) {
    paymentView = view;
    if (openButton) openButton.classList.toggle('active', view === 'OPEN');
    if (paidButton) paidButton.classList.toggle('active', view === 'PAID');
    selected = null;
    renderSelection();
    renderResults();
  }
  if (openButton) openButton.addEventListener('click', () => choosePaymentView('OPEN'));
  if (paidButton) paidButton.addEventListener('click', () => choosePaymentView('PAID'));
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
    mergePending(pending);
    if (cached || pending.length) { renderResults(); renderHistory(); setStatus('Données locales chargées. Synchronisation en arrière-plan…'); }
    flushQueue();
    refresh();
    setInterval(() => { if (!document.hidden) { flushQueue(); refresh(); } }, cfg.syncSeconds * 1000);
    window.addEventListener('online', () => { flushQueue(); refresh(); });
  });
})();
