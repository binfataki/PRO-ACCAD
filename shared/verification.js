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
  const form = $('#form'), input = $('#code'), result = $('#result'), video = $('#scan-video'), scanButton = $('#scan-btn'), log = $('#log');
  let stopScan = null;
  const recent = [];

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

  function render(response, shown) {
    const outcome = OUTCOMES[response.result] || { tone: 'bad', title: String(response.result || 'RÉSULTAT INCONNU'), text: 'Refusez ce reçu et prévenez un administrateur.' };
    const details = response.details || {}, stored = details.receipt || response.receipt || {};
    let extra = '';
    if (response.result === 'DOUBLON' && details.premierLieu) {
      extra = '<p>Premier contrôle : <b>' + esc(details.premierLieu) + '</b>' + (details.premiereDate ? ' le ' + esc(new Date(details.premiereDate).toLocaleString('fr-FR')) : '') + '</p>';
    } else if (response.result === 'VALIDE' && stored.NUMERO_RECU) {
      extra = '<p>Reçu <b>' + esc(stored.NUMERO_RECU) + '</b><br>' + esc(stored['ID DECLARATION'] || '') + '</p>';
    }
    result.innerHTML = '<div class="result-card ' + outcome.tone + '" role="status"><h2>' + esc(outcome.title) + '</h2><p>' + esc(outcome.text) + '</p>' + extra + '</div>';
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
    try {
      const response = await busy(form.querySelector('button[type="submit"]'), 'Vérification…', () => request);
      render(response, isQr ? (window.AccadCore.parsePayload(value).fields || {}).R || 'QR' : value.toUpperCase());
      setStatus('');
    } catch (error) {
      result.innerHTML = '';
      setStatus(error.message, true);
    }
    input.value = '';
  }

  form.addEventListener('submit', event => { event.preventDefault(); verify(input.value); });

  function stopCamera() { if (stopScan) { stopScan(); stopScan = null; } video.hidden = true; scanButton.textContent = 'Scanner le QR'; }
  scanButton.addEventListener('click', () => {
    if (stopScan) { stopCamera(); return; }
    video.hidden = false; scanButton.textContent = 'Arrêter le scan';
    stopScan = window.AccadScanner.start(video, text => { stopCamera(); verify(text); }, {
      onError: error => { stopCamera(); setStatus('Caméra indisponible : ' + error.message + '. Utilisez la saisie manuelle.', true); }
    });
  });
})();
