/*
 * Vérification officielle (Kasindi, Cinq). Un QR est envoyé au serveur, qui contrôle la signature,
 * la cohérence avec la base et refuse tout reçu déjà contrôlé. Un numéro de reçu saisi à la main suit
 * la même règle (une seule ligne de contrôle par reçu).
 */
(function () {
  'use strict';
  const { $, busy, escapeHtml: esc } = window.ACCAD_UI;
  const api = window.ACCAD_API;
  const place = document.body.dataset.location;
  const form = $('#form'), input = $('#code'), result = $('#result'), video = $('#scan-video'), scanButton = $('#scan-btn'), syncButton = $('#sync-btn'), log = $('#log');
  let stopScan = null;
  const recent = [];
  let cacheData = (() => { try { return JSON.parse(localStorage.getItem('accad-trace-pro-verification-cache-v1') || '{}'); } catch (_) { return {}; } })();
  const readCache = () => cacheData;
  const saveCache = async data => { cacheData = {...data, syncedAt: new Date().toISOString()}; localStorage.setItem('accad-trace-pro-verification-cache-v1', JSON.stringify(cacheData)); if (window.ACCAD_OFFLINE) await window.ACCAD_OFFLINE.save(place, cacheData); return cacheData; };
  function cachedReceipt(raw, data) { const text = String(raw || '').trim(); let number = text; try { const parsed = window.AccadCore.parsePayload(text); number = parsed.fields?.R || text; } catch (_) {} return (data.recus || []).find(r => String(r.NUMERO_RECU || '').trim() === String(number).trim()); }
  function showReceipt(raw, data) {
    const old = document.querySelector('#verified-receipt'); if (old) old.remove();
    const receipt = cachedReceipt(raw, data), declaration = receipt && (data.declarations || []).find(r => String(r['ID DECLARATION'] || '') === String(receipt['ID DECLARATION'] || '')),
      payment = receipt && (data.paiements || []).find(p => String(p.NUMERO_RECU || '') === String(receipt.NUMERO_RECU || ''));
    if (!receipt) { result.insertAdjacentHTML('afterend', '<section id="verified-receipt" class="panel"><p class="notice error">Ce reçu n’est pas présent dans la base synchronisée.</p></section>'); return; }
    if (window.AccadReceipt && window.AccadCore) {
      const parsed = window.AccadCore.parsePayload(receipt.QR_PAYLOAD || raw || ''), fields = parsed.ok ? parsed.fields : {};
      const reste = receipt.RESTE_RECU === undefined || receipt.RESTE_RECU === null ? '' : receipt.RESTE_RECU;
      const view = { numero: receipt.NUMERO_RECU, idDeclaration: receipt['ID DECLARATION'], numeroE: declaration?.NUMERO_E || '',
        montant: fields.M || payment?.MONTANT || 0, montantAffiche: payment?.MONTANT ?? fields.M ?? 0,
        agence: declaration?.AGENCE || receipt.AGENCE || '', categorie: declaration?.CATEGORIE || receipt.CATEGORIE || '',
        description: receipt.DESCRIPTION_RECU || '', agent: payment?.ID_AGENT || '', site: receipt.SITE || 'GUI',
        dateHeure: fields.T || window.AccadCore.formatTimestamp(new Date(receipt.DATE || Date.now())),
        signature: parsed.ok ? parsed.S : '', qrPayload: parsed.ok ? (receipt.QR_PAYLOAD || raw) : '',
        partiel: Number(reste) > 0 || String(declaration?.STATUT_PAIEMENT || '').toUpperCase() === 'PARTIEL', reste: reste, statut: receipt.STATUT || 'ACTIF' };
      result.insertAdjacentHTML('afterend', '<section id="verified-receipt" class="panel"><h2>Reçu enregistré</h2><div class="receipt-preview"></div></section>');
      window.AccadReceipt.show(view, document.querySelector('#verified-receipt .receipt-preview'), { logoUrl: '../assets/receipt-logo-58mm-compact.png' })
        .catch(error => setStatus('Reçu impossible à dessiner : ' + error.message, true));
    }
  }

  const verificationPanels = [...document.querySelectorAll('main > .panel')];
  if (verificationPanels.length > 1) {
    verificationPanels[0].id = 'verification-panel-form';
    verificationPanels[1].id = 'verification-panel-history';
    const nav = document.createElement('nav');
    nav.className = 'app-tabs';
    nav.setAttribute('aria-label', 'Navigation de la vérification');
    nav.innerHTML = '<button type="button" data-verification-panel="verification-panel-form">Vérification</button><button type="button" data-verification-panel="verification-panel-history">Historique</button>';
    document.querySelector('main').prepend(nav);
    const activate = id => {
      const target = document.getElementById(id) || verificationPanels[0];
      verificationPanels.forEach(panel => { panel.hidden = panel !== target; });
      nav.querySelectorAll('[data-verification-panel]').forEach(button => button.classList.toggle('active', button.dataset.verificationPanel === target.id));
    };
    nav.querySelectorAll('[data-verification-panel]').forEach(button => button.addEventListener('click', () => activate(button.dataset.verificationPanel)));
    activate('verification-panel-form');
  }

  const OUTCOMES = {
    VALIDE:           { tone: 'ok',   title: 'REÇU VALIDE',            text: 'Paiement complet confirmé. Le bon peut être délivré.' },
    DOUBLON:          { tone: 'warn', title: 'REÇU DÉJÀ CONTRÔLÉ',     text: 'Ce reçu a déjà été présenté. Ne le validez pas une seconde fois.' },
    PAIEMENT_PARTIEL: { tone: 'warn', title: 'PAIEMENT INCOMPLET',     text: 'Le montant attendu pour ce dossier n’est pas atteint.' },
    FALSIFIE:         { tone: 'bad',  title: 'REÇU FALSIFIÉ',          text: 'Signature ou données incohérentes. Refusez ce reçu.' },
    FORMAT_INVALIDE:  { tone: 'bad',  title: 'QR NON RECONNU',         text: 'Ce QR n’est pas un reçu ACCAD TRACE PRO.' },
    VERSION_NON_SUPPORTEE: { tone: 'bad', title: 'VERSION DE QR INCONNUE', text: 'Mettez l’application à jour.' },
    INCONNU:          { tone: 'bad',  title: 'REÇU INCONNU',           text: 'Aucun reçu ne porte ce numéro dans la base.' },
    ANNULE:           { tone: 'bad',  title: 'REÇU ANNULÉ',            text: 'Ce reçu a été annulé. Refusez-le.' },
    NON_CONFIRME:     { tone: 'bad',  title: 'PAIEMENT NON CONFIRMÉ',  text: 'Le paiement lié à ce reçu n’est pas confirmé.' }
  };

  function render(response, shown, scanned) {
    const outcome = OUTCOMES[response.result] || { tone: 'bad', title: String(response.result || 'RÉSULTAT INCONNU'), text: 'Refusez ce reçu et prévenez un administrateur.' };
    const details = response.details || {}, stored = details.receipt || response.receipt || {};
    let extra = '';
    if (response.result === 'DOUBLON' && details.premierLieu) {
      extra = '<p>Premier contrôle : <b>' + esc(details.premierLieu) + '</b>' + (details.premiereDate ? ' le ' + esc(new Date(details.premiereDate).toLocaleString('fr-FR')) : '') + '</p>';
    } else if (response.result === 'VALIDE' && stored.NUMERO_RECU) {
      extra = '<p>Reçu <b>' + esc(stored.NUMERO_RECU) + '</b><br>' + esc(stored['ID DECLARATION'] || '') + '</p>';
    }
    result.innerHTML = '<div class="result-card ' + outcome.tone + '" role="status"><h2>' + esc(outcome.title) + '</h2><p>' + esc(outcome.text) + '</p>' + extra + '<button type="button" class="secondary" id="view-verified-receipt">Voir le reçu</button></div>';
    document.querySelector('#view-verified-receipt').onclick = () => showReceipt(scanned || shown, {...readCache(), recus: stored.NUMERO_RECU ? [stored, ...(readCache().recus || []).filter(r => r.NUMERO_RECU !== stored.NUMERO_RECU)] : (readCache().recus || [])});
    recent.unshift({ at: new Date(), label: shown, title: outcome.title, tone: outcome.tone });
    log.innerHTML = recent.slice(0, 10).map(r => '<li><span>' + esc(r.at.toLocaleTimeString('fr-FR')) + ' · ' + esc(r.label) + '</span><b class="' + r.tone + '">' + esc(r.title) + '</b></li>').join('');
    if (navigator.vibrate) navigator.vibrate(outcome.tone === 'ok' ? 80 : [120, 60, 120]);
  }

  async function verify(text) {
    const value = String(text || '').trim();
    if (!value) return;
    const isQr = /^AT\d+\|/.test(value);
    const request = isQr
      ? api.request('verification.qr', { verification: { payload: value, LIEU_VERIFICATION: place } })
      : api.request('verification.create', { verification: { NUMERO_RECU: value.toUpperCase(), LIEU_VERIFICATION: place } });
    const local = cachedReceipt(value, cacheData);
    if (navigator.onLine === false && local) {
      const payment = (cacheData.paiements || []).find(p => String(p.NUMERO_RECU || '') === String(local.NUMERO_RECU || ''));
      const declaration = (cacheData.declarations || []).find(r => String(r['ID DECLARATION'] || '') === String(local['ID DECLARATION'] || ''));
      const valid = String(local.STATUT || '').toUpperCase() === 'ACTIF' && String(payment?.STATUT || '').toUpperCase() === 'CONFIRME' && String(declaration?.STATUT_PAIEMENT || '').toUpperCase() === 'PAYE';
      render({result: valid ? 'VALIDE' : 'NON_CONFIRME', details: {receipt: local}}, value, value);
      setStatus(valid ? 'Reçu conforme dans la copie locale synchronisée.' : 'Reçu non conforme dans la copie locale.', !valid); input.value = ''; return;
    }
    try {
      const response = await busy(form.querySelector('button[type="submit"]'), 'Vérification…', () => request);
      render(response, isQr ? (window.AccadCore.parsePayload(value).fields || {}).R || 'QR' : value.toUpperCase(), value);
      setStatus('');
    } catch (error) {
      const cached = cacheData, receipt = cachedReceipt(value, cached), payment = receipt && (cached.paiements || []).find(p => String(p.NUMERO_RECU || '') === String(receipt.NUMERO_RECU || '')), declaration = receipt && (cached.declarations || []).find(r => String(r['ID DECLARATION'] || '') === String(receipt['ID DECLARATION'] || ''));
      if (receipt) { const valid = String(receipt.STATUT || '').toUpperCase() === 'ACTIF' && String(payment?.STATUT || '').toUpperCase() === 'CONFIRME' && String(declaration?.STATUT_PAIEMENT || '').toUpperCase() === 'PAYE'; render({result: valid ? 'VALIDE' : 'NON_CONFIRME', details: {receipt}}, value, value); setStatus(valid ? 'Reçu conforme hors connexion.' : 'Reçu non conforme hors connexion.', !valid); }
      else { result.innerHTML = ''; setStatus(error.message, true); }
    }
    input.value = '';
  }

  form.addEventListener('submit', event => { event.preventDefault(); verify(input.value); });

  function stopCamera() { if (stopScan) { stopScan(); stopScan = null; } video.hidden = true; scanButton.textContent = 'Scanner le QR'; const torch = $('#torch-btn'); if (torch) torch.hidden = true; }
  const torchButton = document.createElement('button'); torchButton.type = 'button'; torchButton.className = 'secondary'; torchButton.id = 'torch-btn'; torchButton.textContent = 'Activer la torche'; torchButton.hidden = true; scanButton?.insertAdjacentElement('afterend', torchButton);
  scanButton.addEventListener('click', () => {
    if (stopScan) { stopCamera(); return; }
    video.hidden = false; scanButton.textContent = 'Arrêter le scan';
    stopScan = window.AccadScanner.start(video, text => { stopCamera(); verify(text); }, {
      onReady: camera => { torchButton.hidden = !camera.hasTorch; torchButton.onclick = () => { const on = camera.toggleTorch(); torchButton.textContent = on ? 'Éteindre la torche' : 'Activer la torche'; }; },
      onError: error => { stopCamera(); setStatus('Caméra indisponible : ' + error.message + '. Utilisez la saisie manuelle.', true); }
    });
  });
  async function refreshCache(silent) {
    try { const data = await api.request('sync', {}); await saveCache(data); if (!silent) setStatus(`Base synchronisée : ${(data.recus || []).length} reçus, ${(data.paiements || []).length} paiements et ${(data.declarations || []).length} déclarations conservés hors connexion.`); return data; }
    catch (error) { if (!silent) setStatus(error.message, true); return null; }
  }
  syncButton?.addEventListener('click', async () => { syncButton.disabled = true; syncButton.textContent = 'Synchronisation…'; try { await refreshCache(false); } finally { syncButton.disabled = false; syncButton.textContent = 'Synchroniser la base'; } });
  window.ACCAD_AUTH_READY?.then(async () => {
    const stored = window.ACCAD_OFFLINE ? await window.ACCAD_OFFLINE.load(place).catch(() => null) : null;
    if (stored) cacheData = stored;
    refreshCache(true);
    setInterval(() => { if (!document.hidden && navigator.onLine !== false) refreshCache(true); }, (window.ACCAD_TRACE_PRO.syncSeconds || 45) * 1000);
  });
})();
