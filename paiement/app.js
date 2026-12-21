const form = document.querySelector('#form');
const submitButton = form?.querySelector('button[type="submit"],button:not([type])');
const fixedSite = window.ACCAD_SITE?.serviceId;
const siteNames = {'617B001':'Amicongo','617B002':'Jokas','617B000':'Hors entrepôt','GUICHET':'Guichet'};
const serviceField = form?.querySelector('[name="service"]');
if (serviceField && fixedSite) {
  serviceField.innerHTML = `<option value="${fixedSite}">${siteNames[fixedSite] || fixedSite}</option>`;
  serviceField.value = fixedSite;
  serviceField.disabled = true;
  const fixedNote = document.createElement('small');
  fixedNote.className = 'muted fixed-site-note';
  fixedNote.textContent = `Site de paiement fixé : ${siteNames[fixedSite] || fixedSite}`;
  serviceField.closest('label')?.appendChild(fixedNote);
}
function setupPaymentTabs() {
  const main = document.querySelector('main');
  if (!main || document.querySelector('.app-tabs')) return;
  const nav = document.createElement('nav');
  nav.className = 'app-tabs';
  nav.setAttribute('aria-label', 'Navigation de l’espace paiement');
  nav.innerHTML = '<button type="button" class="active" data-payment-tab="payment">Paiement</button><button type="button" data-payment-tab="verification">Vérification</button><button type="button" data-payment-tab="history">Historique</button><button type="button" class="sync-tab" data-payment-tab="sync">Synchroniser</button>';
  main.before(nav);
  const paymentPanel = form?.closest('.panel');
  function activate(name) {
    nav.querySelectorAll('[data-payment-tab]').forEach(button => button.classList.toggle('active', button.dataset.paymentTab === name));
    if (name === 'payment') paymentPanel?.scrollIntoView({behavior:'smooth', block:'start'});
    if (name === 'history') { ensureHistory(); document.querySelector('#payment-history')?.scrollIntoView({behavior:'smooth', block:'start'}); }
    if (name === 'verification') {
      const internal = document.querySelector('#internal-form')?.closest('section');
      if (internal) internal.scrollIntoView({behavior:'smooth', block:'start'});
      else window.location.href = fixedSite === '617B002' ? '../verification-kasindi/' : '../verification/';
    }
  }
  nav.querySelectorAll('[data-payment-tab]').forEach(button => button.addEventListener('click', async () => {
    if (button.dataset.paymentTab !== 'sync') { activate(button.dataset.paymentTab); return; }
    button.classList.add('busy'); button.textContent = 'Synchronisation…';
    try { const data = await ACCAD_API.request('sync', {}, 'GET'); renderHistory(data); setStatus(`Synchronisé : ${data.declarations?.length || 0} déclaration(s).`); }
    catch (error) { setStatus(error.message, true); }
    finally { button.classList.remove('busy'); button.textContent = 'Synchroniser'; }
  }));
}
setupPaymentTabs();
const receiptReady = window.AccadReceipt ? Promise.resolve() : (async () => {
  for (const href of ['../shared/receipt.css', '../shared/receipt-thermal.css']) { const style = document.createElement('link'); style.rel = 'stylesheet'; style.href = href; document.head.appendChild(style); }
  const scripts = ['../shared/vendor/qrcode-generator.js', '../shared/accad-core.js', '../shared/accad-qr.js', '../shared/accad-receipt.js'];
  for (const src of scripts) await new Promise((resolve, reject) => { const tag = document.createElement('script'); tag.src = src; tag.onload = resolve; tag.onerror = reject; document.head.appendChild(tag); });
})();
function showReceipt(data) {
  const zone = document.querySelector('#receipt');
  if (!zone || !data.receiptData || !window.AccadReceipt) return;
  const receipt = data.receiptData;
  zone.innerHTML = window.AccadReceipt.render(receipt, {logoUrl: '../assets/receipt-logo-58mm-compact.png', cssUrls: ['../shared/receipt.css', '../shared/receipt-thermal.css']}) + '<div class="actions receipt-actions"><button type="button" id="print-receipt">Imprimer le reçu</button></div>';
  const print = document.querySelector('#print-receipt');
  if (print) { print.focus(); print.onclick = () => window.AccadReceipt.print(receipt, {logoUrl: '../assets/receipt-logo-58mm-compact.png', cssUrls: ['../shared/receipt.css', '../shared/receipt-thermal.css']}); }
}
let lastSync = {paiements: [], recus: [], declarations: []};
function ensureHistory() {
  let section = document.querySelector('#payment-history');
  if (!section) {
    section = document.createElement('section');
    section.id = 'payment-history';
    section.className = 'panel';
    section.innerHTML = '<h2>Historique des paiements</h2><p class="muted">Les paiements enregistrés dans cet espace apparaîtront ici.</p><div class="payment-history-list"></div>';
    document.querySelector('#receipt')?.closest('.panel')?.after(section);
  }
  return section;
}
function compactTimestamp(value) {
  const d = new Date(value || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const local = new Date(d.getTime() + 120 * 60000);
  const p = n => String(n).padStart(2, '0');
  return `${local.getUTCFullYear()}${p(local.getUTCMonth()+1)}${p(local.getUTCDate())}T${p(local.getUTCHours())}${p(local.getUTCMinutes())}${p(local.getUTCSeconds())}`;
}
function receiptFromPayment(payment, data) {
  const declarationId = String(payment['ID DECLARATION'] || '');
  const declaration = (data.declarations || []).find(r => String(r['ID DECLARATION'] || '') === declarationId) || {};
  const stored = (data.recus || []).find(r => String(r.NUMERO_RECU || '') === String(payment.NUMERO_RECU || '')) || {};
  const payload = String(stored.QR_PAYLOAD || '');
  const timestamp = (payload.match(/\|T:([^|]+)/) || [])[1] || compactTimestamp(payment.DATE);
  const signature = (payload.match(/\|S:([^|]+)/) || [])[1] || '';
  const service = String(payment.ID_SERVICE || fixedSite || 'GUICHET').toUpperCase();
  const site = ({'617B001':'AMI','617B002':'JOK','617B000':'HEX','HORS_ENTREPOT':'HEX','GUICHET':'GUI'})[service] || service;
  const qrAmount = (payload.match(/\|M:([^|]+)/) || [])[1];
  return {numero: payment.NUMERO_RECU, idDeclaration: declarationId, numeroE: declaration.NUMERO_E || '', montant: qrAmount || payment.MONTANT || 0, categorie: declaration.CATEGORIE || '', description: stored.DESCRIPTION_RECU || '', reste: stored.RESTE_RECU || '', partiel: !signature, agence: declaration.AGENCE || '', plaque: '', agent: payment.ID_AGENT || '', dateHeure: timestamp, site, signature, statut: 'ACTIF'};
}
function renderHistory(data) {
  lastSync = data || lastSync;
  const section = ensureHistory(), list = section.querySelector('.payment-history-list');
  const agentId = String(window.ACCAD_SESSION?.id || '').toUpperCase();
  const rows = (lastSync.paiements || []).filter(p => String(p.STATUT || '').toUpperCase() === 'CONFIRME' && (!agentId || String(p.ID_AGENT || '').toUpperCase() === agentId) && (!fixedSite || fixedSite === 'GUICHET' || String(p.ID_SERVICE || '').toUpperCase() === fixedSite));
  if (!rows.length) { list.innerHTML = '<p class="muted">Aucun paiement enregistré pour cet agent dans cet espace.</p>'; return; }
  const esc = window.escapeHtml || (v => String(v ?? ''));
  list.innerHTML = rows.slice().reverse().map((p, i) => `<div class="payment-history-row"><div><b>${esc(p.NUMERO_RECU || 'Reçu sans numéro')}</b><small>${esc(p['ID DECLARATION'] || '—')} · ${esc(p.DATE || '')} · ${Math.round(Number(p.MONTANT || 0))} USD</small></div><button type="button" data-history-index="${i}">Voir / imprimer</button></div>`).join('');
  list.querySelectorAll('[data-history-index]').forEach((button, i) => button.addEventListener('click', async () => { const payment = rows.slice().reverse()[i]; await receiptReady; showReceipt({receiptData: receiptFromPayment(payment, lastSync)}); document.querySelector('#receipt')?.closest('.panel')?.scrollIntoView({behavior:'smooth', block:'start'}); }));
}
async function loadHistory() {
  try { renderHistory(await ACCAD_API.request('sync', {}, 'GET')); } catch (error) { ensureHistory().querySelector('.payment-history-list').innerHTML = `<p class="notice error">${window.escapeHtml(error.message)}</p>`; }
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (form.dataset.paymentBusy === 'true' || form.dataset.paymentBusy === 'done') return;
  form.dataset.paymentBusy = 'true';
  if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Traitement…'; }
  const values = new FormData(form);
  try {
    const data = await ACCAD_API.request('payment.create', {payment: {'ID DECLARATION': values.get('id'), ID_AGENT: values.get('agent'), CODE: values.get('agentCode'), ID_SERVICE: window.ACCAD_SITE?.serviceId || values.get('service'), MONTANT: Number(values.get('amount')), DEVISE: 'USD'}});
    await receiptReady; showReceipt(data); const expected = Number(data.expectedAmount || 0), total = Number(data.totalPaid || 0);
    renderHistory({...lastSync, paiements: [...(lastSync.paiements || []), data.payment], recus: [...(lastSync.recus || []), {NUMERO_RECU: data.receipt, QR_PAYLOAD: data.qrPayload}]});
    setStatus(expected > 0 && total < expected ? `Paiement partiel enregistré : ${Math.round(total)} / ${Math.round(expected)} USD.` : 'Paiement enregistré et reçu prêt à imprimer.');
    form.dataset.paymentBusy = 'done';
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Paiement confirmé'; }
  } catch (error) {
    form.dataset.paymentBusy = 'false';
    if (submitButton) { submitButton.disabled = false; submitButton.textContent = 'Réessayer le paiement'; }
    setStatus(error.message, true);
  }
});
document.querySelector('#sync').onclick = async () => { try { const data = await ACCAD_API.request('sync', {}, 'GET'); renderHistory(data); setStatus(`Synchronisé : ${data.declarations?.length || 0} déclaration(s).`); } catch (error) { setStatus(error.message, true); } };
window.ACCAD_AUTH_READY?.then(loadHistory);
