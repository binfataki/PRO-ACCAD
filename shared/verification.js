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
  const form = $('#form'), input = $('#code'), result = $('#result'), video = $('#scan-video'), scanButton = $('#scan-btn'), syncButton = $('#sync-btn'), manualToggle = $('#manual-toggle'), log = $('#log');
  let stopScan = null;
  let cameraVideo = null;
  const recent = [];
  let cacheData = (() => { try { return JSON.parse(localStorage.getItem('accad-trace-pro-verification-cache-v1') || '{}'); } catch (_) { return {}; } })();
  const readCache = () => cacheData;
  const saveCache = async data => {
    data = enrichQrCache(data || {});
    const known = [...(cacheData.verifications || []), ...(data.verifications || [])];
    const verifications = [...new Map(known.map(v => [String(v.ID_VERIFICATION || `${v.NUMERO_RECU}|${v.LIEU}|${v.DATE}`), v])).values()];
    cacheData = {...data, verifications, syncedAt: new Date().toISOString()};
    localStorage.setItem('accad-trace-pro-verification-cache-v1', JSON.stringify(cacheData));
    if (window.ACCAD_OFFLINE) await window.ACCAD_OFFLINE.save(place, cacheData);
    return cacheData;
  };
  const persistLocalCache = async () => { localStorage.setItem('accad-trace-pro-verification-cache-v1', JSON.stringify(cacheData)); if (window.ACCAD_OFFLINE) await window.ACCAD_OFFLINE.save(place, cacheData); };
  const parsedQr = raw => { try { return window.AccadCore.parsePayload(String(raw || '').trim()); } catch (_) { return {ok: false}; } };
  function receiptPayload(receipt, data) {
    const stored = String(receipt?.QR_PAYLOAD || '').trim();
    if (parsedQr(stored).ok) return stored;
    const declaration = (data.declarations || []).find(row => String(row['ID DECLARATION'] || '') === String(receipt?.['ID DECLARATION'] || '')) || {};
    const payment = (data.paiements || []).find(row => String(row.NUMERO_RECU || '') === String(receipt?.NUMERO_RECU || '')) || {};
    const agency = (data.agences || []).find(row => String(row.NOM_AGENCE || '').trim().toUpperCase() === String(declaration.AGENCE || receipt?.AGENCE || '').trim().toUpperCase());
    const date = receipt?.DATE_RECU || receipt?.DATE || payment.DATE;
    try {
      const timestamp = /^\d{8}T\d{6}$/.test(String(date || '')) ? String(date) : window.AccadCore.formatTimestamp(new Date(date));
      return window.AccadCore.buildPayload({
        R: receipt?.NUMERO_RECU,
        A: agency?.NOM_COURT || receipt?.AGENCE_COURT || declaration.AGENCE || receipt?.AGENCE,
        E: declaration.NUMERO_E,
        D: receipt?.['ID DECLARATION'] || declaration['ID DECLARATION'],
        M: receipt?.MONTANT_RECU ?? receipt?.MONTANT ?? payment.MONTANT,
        T: timestamp,
        P: 'F'
      });
    } catch (_) { return ''; }
  }
  function enrichQrCache(data) {
    const index = (data.recus || []).map(receipt => {
      const payload = receiptPayload(receipt, data), parsed = parsedQr(payload);
      return parsed.ok ? { numero: receipt.NUMERO_RECU, payload, fields: parsed.fields } : null;
    }).filter(Boolean);
    return {...data, qrIndex: index};
  }
  const qrIsNewerThanCache = fields => {
    if (!fields || !fields.T || !cacheData.syncedAt) return false;
    const t = fields.T.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5:$6+02:00');
    const qrTime = Date.parse(t), syncTime = Date.parse(cacheData.syncedAt);
    return Number.isFinite(qrTime) && Number.isFinite(syncTime) && qrTime > syncTime;
  };
  const rememberVerification = async (row, number, outcome, payload) => {
    const verification = row || {ID_VERIFICATION: 'LOCAL-' + Date.now(), NUMERO_RECU: number, LIEU: place, ID_AGENT: window.ACCAD_SESSION?.agent?.ID_AGENT || '', RESULTAT: outcome, DATE: new Date().toISOString(), MODE: 'QR', QR_PAYLOAD: payload || ''};
    cacheData.verifications = [...(cacheData.verifications || []), verification];
    await persistLocalCache();
  };
  function cachedReceipt(raw, data) { const text = String(raw || '').trim(); let number = text; try { const parsed = window.AccadCore.parsePayload(text); number = parsed.fields?.R || text; } catch (_) {} return (data.recus || []).find(r => String(r.NUMERO_RECU || '').trim() === String(number).trim()); }
  function qrMatchesCachedReceipt(scanned, receipt, data) {
    // QR_PAYLOAD est la seule preuve exacte du contenu émis. Quand il est
    // absent, receiptPayload() reconstruit un QR pour l'affichage, mais cette
    // reconstruction ne peut pas garantir l'heure T ni les champs A/E/P du QR
    // imprimé. Les comparer provoquerait de faux QR_NON_CONFORME.
    const authoritativeText = String(receipt?.QR_PAYLOAD || '').trim();
    const authoritative = parsedQr(authoritativeText).ok;
    const storedText = authoritative ? authoritativeText : receiptPayload(receipt, data);
    if (!storedText) return null;
    const scannedQr = parsedQr(scanned), storedQr = parsedQr(storedText);
    if (!scannedQr.ok || !storedQr.ok) return null;
    const a = scannedQr.fields, b = storedQr.fields;
    // Comparaison des données décodées, jamais des chaînes QR brutes.
    // Les formats anciens et nouveaux peuvent représenter le même reçu.
    const norm = (key, value) => {
      const text = String(value == null ? '' : value).trim();
      if (key === 'R' || key === 'D' || key === 'A' || key === 'P') return text.toUpperCase();
      if (key === 'M') return Number.isFinite(Number(text)) ? Number(text).toFixed(2) : text;
      return text;
    };
    // R, D et M identifient le reçu. T n'est opposable que si le cache
    // contient le QR original ; une date reconstruite depuis DATE_RECU/DATE
    // peut différer de quelques secondes ou de format sans que le reçu soit
    // falsifié.
    if (!['R', 'D', 'M'].every(key => norm(key, a[key]) === norm(key, b[key]))) return false;
    if (authoritative && norm('T', a.T) !== norm('T', b.T)) return false;
    if (!authoritative) return true;
    // Les champs étendus sont comparés seulement lorsqu’ils existent dans les
    // deux versions du QR. Cela évite de rejeter un ancien QR valide parce que
    // le cache conserve encore le format court.
    if (a.A !== undefined && b.A !== undefined && norm('A', a.A) !== norm('A', b.A)) return false;
    if (a.E !== undefined && b.E !== undefined && norm('E', a.E) !== norm('E', b.E)) return false;
    if (a.P !== undefined && b.P !== undefined && norm('P', a.P) !== norm('P', b.P)) return false;
    return true;
  }
  function showReceipt(raw, data) {
    const old = document.querySelector('#verified-receipt'); if (old) old.remove();
    const receipt = cachedReceipt(raw, data), declaration = receipt && (data.declarations || []).find(r => String(r['ID DECLARATION'] || '') === String(receipt['ID DECLARATION'] || '')),
      payment = receipt && (data.paiements || []).find(p => String(p.NUMERO_RECU || '') === String(receipt.NUMERO_RECU || ''));
    if (!receipt) { result.insertAdjacentHTML('afterend', '<section id="verified-receipt" class="panel"><p class="notice error">Ce reçu n’est pas présent dans la base synchronisée.</p></section>'); return; }
    if (window.AccadReceipt && window.AccadCore) {
      const parsed = window.AccadCore.parsePayload(receiptPayload(receipt, data) || raw || ''), fields = parsed.ok ? parsed.fields : {};
      const reste = receipt.RESTE_RECU === undefined || receipt.RESTE_RECU === null ? '' : receipt.RESTE_RECU;
      const view = { numero: receipt.NUMERO_RECU, idDeclaration: receipt['ID DECLARATION'], numeroE: declaration?.NUMERO_E || '',
        montant: fields.M || payment?.MONTANT || 0, montantAffiche: payment?.MONTANT ?? fields.M ?? 0,
        agence: declaration?.AGENCE || receipt.AGENCE || '', categorie: declaration?.CATEGORIE || receipt.CATEGORIE || '',
        description: receipt.DESCRIPTION_RECU || '', agent: payment?.ID_AGENT || '', site: receipt.SITE || 'GUI',
        dateHeure: fields.T || window.AccadCore.formatTimestamp(new Date(receipt.DATE || Date.now())),
        signature: parsed.ok ? parsed.S : '', qrPayload: parsed.ok ? (receiptPayload(receipt, data) || raw) : '',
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
    const nav = document.querySelector('.verification-top-tabs') || (() => {
      const fallback = document.createElement('nav');
      fallback.className = 'verification-top-tabs';
      fallback.setAttribute('aria-label', 'Navigation de la vérification');
      fallback.innerHTML = '<button type="button" data-verification-panel="verification-panel-form">Vérification</button><button type="button" data-verification-panel="verification-panel-history">Historique</button>';
      document.querySelector('.top')?.appendChild(fallback);
      return fallback;
    })();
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
    FALSIFIE:         { tone: 'bad',  title: 'REÇU FALSIFIÉ',          text: 'Signature officiellement invalide. Refusez ce reçu.' },
    QR_NON_CONFORME:  { tone: 'bad',  title: 'QR NON CONFORME',        text: 'Le QR ne correspond pas au reçu synchronisé. Prenez une photo pour audit.' },
    FORMAT_INVALIDE:  { tone: 'bad',  title: 'QR NON RECONNU',         text: 'Ce QR n’est pas un reçu ACCAD TRACE PRO.' },
    VERSION_NON_SUPPORTEE: { tone: 'bad', title: 'VERSION DE QR INCONNUE', text: 'Mettez l’application à jour.' },
    INCONNU:          { tone: 'bad',  title: 'REÇU INCONNU',           text: 'Aucun reçu ne porte ce numéro dans la base.' },
    ANNULE:           { tone: 'bad',  title: 'REÇU ANNULÉ',            text: 'Ce reçu a été annulé. Refusez-le.' },
    NON_CONFIRME:     { tone: 'bad',  title: 'PAIEMENT NON CONFIRMÉ',  text: 'Le paiement lié à ce reçu n’est pas confirmé.' }
    ,MISE_A_JOUR_REQUISE: { tone: 'warn', title: 'MISE À JOUR REQUISE', text: 'Ce reçu a été émis après la dernière synchronisation. Synchronisez la base avant de recommencer.' }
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
    const suspicious = ['DOUBLON', 'FALSIFIE', 'QR_NON_CONFORME', 'FORMAT_INVALIDE', 'INCONNU'].includes(response.result);
    result.innerHTML = '<div class="result-card ' + outcome.tone + '" role="status"><h2>' + esc(outcome.title) + '</h2><p>' + esc(outcome.text) + '</p>' + extra + '<button type="button" class="secondary" id="view-verified-receipt">Voir le reçu</button>' + (suspicious ? '<p class="notice warn"><b>Audit requis :</b> prenez une photo du reçu avec l’appareil photo du téléphone, puis envoyez-la par WhatsApp ou par le canal d’audit prévu.</p>' : '') + '</div>';
    document.querySelector('#view-verified-receipt').onclick = () => showReceipt(scanned || shown, {...readCache(), recus: stored.NUMERO_RECU ? [stored, ...(readCache().recus || []).filter(r => r.NUMERO_RECU !== stored.NUMERO_RECU)] : (readCache().recus || [])});
    recent.unshift({ at: new Date(), label: shown, title: outcome.title, tone: outcome.tone });
    log.innerHTML = recent.slice(0, 10).map(r => '<li><span>' + esc(r.at.toLocaleTimeString('fr-FR')) + ' · ' + esc(r.label) + '</span><b class="' + r.tone + '">' + esc(r.title) + '</b></li>').join('');
    if (navigator.vibrate) navigator.vibrate(outcome.tone === 'ok' ? 80 : [120, 60, 120]);
  }

  async function verify(text) {
    const value = String(text || '').trim();
    if (!value) return;
    const isQr = /^AT\d+\|/.test(value);
    const parsed = isQr ? parsedQr(value) : {ok: false};
    const number = isQr && parsed.ok ? parsed.fields.R : value.toUpperCase();
    if (isQr && !parsed.ok) { await rememberVerification(null, value, 'QR_NON_CONFORME', value); render({result: 'QR_NON_CONFORME', details: {}}, 'QR', value); setStatus('QR non conforme.', true); input.value = ''; return; }
    // Priorité n°1 : un reçu émis après la dernière synchronisation doit
    // toujours provoquer une mise à jour avant toute autre conclusion locale.
    if (isQr && qrIsNewerThanCache(parsed.fields)) {
      render({result: 'MISE_A_JOUR_REQUISE', details: {}}, number, value); setStatus('Synchronisez la base avant de retenter ce scan.', true); input.value = ''; return;
    }
    const local = cachedReceipt(value, cacheData);
    const qrMatch = isQr && local ? qrMatchesCachedReceipt(value, local, cacheData) : null;
    if (isQr && local && qrMatch === false) {
      await rememberVerification(null, number, 'QR_NON_CONFORME', value);
      render({result: 'QR_NON_CONFORME', details: {receipt: local}}, number, value); setStatus('Le QR ne correspond pas au reçu synchronisé.', true); input.value = ''; return;
    }
    // Une ancienne erreur de comparaison ne doit pas bloquer le nouveau
    // contrôle comme s’il s’agissait d’un doublon réellement validé.
    const previousLocal = (cacheData.verifications || []).find(v =>
      String(v.NUMERO_RECU || '') === String(number) &&
      String(v.LIEU || v.SITE || '').trim().toUpperCase() === String(place || '').trim().toUpperCase() &&
      !['MISE_A_JOUR_REQUISE', 'QR_NON_CONFORME', 'FORMAT_INVALIDE', 'INCONNU'].includes(String(v.RESULTAT || '').toUpperCase())
    );
    if (previousLocal) {
      await rememberVerification(null, number, 'DOUBLON', value);
      render({result: 'DOUBLON', details: {premierLieu: previousLocal.LIEU, premiereDate: previousLocal.DATE, premierAgent: previousLocal.ID_AGENT}}, number, value);
      setStatus('Ce reçu a déjà été scanné sur ce site. Photo obligatoire pour audit.', true); input.value = ''; return;
    }
    // Le contrôle est volontairement local : la synchronisation a déjà fourni
    // les reçus nécessaires. Aucun appel serveur ne doit être fait au scan.
    if (local) {
      if (isQr && qrMatch === null) {
        await rememberVerification(null, number, 'QR_NON_CONFORME', value);
        render({result: 'QR_NON_CONFORME', details: {receipt: local}}, number, value); setStatus('Le QR ne peut pas être comparé au reçu synchronisé.', true); input.value = ''; return;
      }
      const payment = (cacheData.paiements || []).find(p => String(p.NUMERO_RECU || '') === String(local.NUMERO_RECU || ''));
      const declaration = (cacheData.declarations || []).find(r => String(r['ID DECLARATION'] || '') === String(local['ID DECLARATION'] || ''));
      const valid = String(local.STATUT || '').toUpperCase() === 'ACTIF' && String(payment?.STATUT || '').toUpperCase() === 'CONFIRME' && String(declaration?.STATUT_PAIEMENT || '').toUpperCase() === 'PAYE';
      await rememberVerification(null, number, valid ? 'VALIDE' : 'NON_CONFIRME', value);
      render({result: valid ? 'VALIDE' : 'NON_CONFIRME', details: {receipt: local}}, number, value);
      setStatus(valid ? 'Reçu conforme dans la copie locale synchronisée.' : 'Paiement non confirmé dans la copie locale.', !valid); input.value = ''; return;
    }
    await rememberVerification(null, number, 'INCONNU', value);
    render({result: 'INCONNU', details: {}}, number, value);
    setStatus('Ce reçu n’est pas présent dans la base synchronisée. Synchronisez avant de contrôler.', true);
    input.value = '';
  }

  form.addEventListener('submit', event => { event.preventDefault(); verify(input.value); });


  const cameraScreen = document.createElement('section');
  cameraScreen.className = 'camera-screen'; cameraScreen.hidden = true; cameraScreen.setAttribute('aria-label', 'Scanner un reçu');
  cameraScreen.innerHTML = '<div class="camera-screen-head"><button type="button" class="camera-back" aria-label="Retour">←</button><strong>Scanner le QR</strong><button type="button" class="camera-torch" hidden>Activer la torche</button></div><div class="camera-view"><video class="camera-screen-video" playsinline></video><div class="camera-reticle" aria-hidden="true"></div></div><p class="camera-help">Placez le QR dans le cadre</p>';
  document.body.appendChild(cameraScreen);
  cameraVideo = cameraScreen.querySelector('.camera-screen-video');
  const backButton = cameraScreen.querySelector('.camera-back'), torchButton = cameraScreen.querySelector('.camera-torch');
  function stopCamera() {
    if (stopScan) { stopScan(); stopScan = null; }
    cameraScreen.hidden = true; document.body.classList.remove('camera-open');
    if (cameraVideo) { cameraVideo.pause(); cameraVideo.srcObject = null; }
    torchButton.hidden = true; torchButton.disabled = false; torchButton.textContent = 'Activer la torche';
  }
  function openCamera() {
    cameraScreen.hidden = false; document.body.classList.add('camera-open');
    stopScan = window.AccadScanner.start(cameraVideo, text => { stopCamera(); verify(text); }, {
      onReady: camera => { torchButton.hidden = false; torchButton.disabled = !camera.hasTorch; torchButton.textContent = camera.hasTorch ? 'Activer la torche' : 'Torche indisponible'; torchButton.onclick = () => { if (!camera.hasTorch) return; const on = camera.toggleTorch(); torchButton.textContent = on ? 'Éteindre la torche' : 'Activer la torche'; }; },
      onError: error => { stopCamera(); setStatus('Caméra indisponible : ' + error.message + '. Utilisez la saisie manuelle.', true); }
    });
  }
  scanButton.addEventListener('click', openCamera);
  backButton.addEventListener('click', stopCamera);
  manualToggle?.addEventListener('click', () => { form.hidden = !form.hidden; manualToggle.textContent = form.hidden ? 'Saisir le numéro du reçu' : 'Masquer la saisie'; if (!form.hidden) input.focus(); });
  async function refreshCache(silent) {
    try {
      const pending = (cacheData.verifications || []).filter(v => String(v.ID_VERIFICATION || '').startsWith('LOCAL-') && !v.SYNCED_AT);
      if (api.session.get()) for (const verification of pending) {
        try {
          let uploaded;
          try {
            uploaded = await api.request('verification.sync', {verification});
          } catch (_) {
            // Compatibilité avec les versions déjà déployées de l'API centrale.
            // Cette requête n'est exécutée qu'ici, pendant Synchroniser, jamais pendant le scan.
            uploaded = await api.request('verification.create', {verification: {
              receipt: verification.NUMERO_RECU,
              location: verification.LIEU
            }});
          }
          const saved = uploaded.verification || verification;
          cacheData.verifications = (cacheData.verifications || []).map(v => String(v.ID_VERIFICATION) === String(verification.ID_VERIFICATION) ? {...v, ...saved, SYNCED_AT: new Date().toISOString()} : v);
        } catch (_) { /* Le contrôle reste conservé localement et sera renvoyé à la prochaine synchronisation. */ }
      }
      await persistLocalCache();
      const data = await api.request('sync', {PREAUTH_SYNC: !api.session.get()});
      data.verifications = [...(data.verifications || []), ...(cacheData.verifications || []).filter(v => v.SYNCED_AT)];
      await saveCache(data);
      if (!silent) setStatus(`Base synchronisée : ${(data.recus || []).length} reçus, ${(data.paiements || []).length} paiements, ${(data.verifications || []).length} vérifications et ${(data.declarations || []).length} déclarations conservés hors connexion.`);
      return data;
    }
    catch (error) { if (!silent) setStatus(error.message, true); return null; }
  }
  syncButton?.addEventListener('click', async () => { syncButton.disabled = true; syncButton.textContent = 'Synchronisation…'; try { await refreshCache(false); } finally { syncButton.disabled = false; syncButton.textContent = 'Synchroniser la base'; } });
  // Le cache initial doit pouvoir être préparé avant la connexion de l'agent.
  refreshCache(true);
  window.ACCAD_AUTH_READY?.then(async () => {
    const stored = window.ACCAD_OFFLINE ? await window.ACCAD_OFFLINE.load(place).catch(() => null) : null;
    if (stored) cacheData = enrichQrCache(stored);
    refreshCache(true);
    setInterval(() => { if (!document.hidden && navigator.onLine !== false) refreshCache(true); }, (window.ACCAD_TRACE_PRO.syncSeconds || 45) * 1000);
  });
})();
