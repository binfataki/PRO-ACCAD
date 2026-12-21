/*
 * Contrôle interne (espaces de paiement) : confirme LOCALEMENT qu'un paiement existe, à partir des
 * données synchronisées. Il n'écrit rien sur le serveur et ne remplace pas la vérification officielle
 * (Kasindi / Cinq), qui contrôle la signature. Un reçu déjà contrôlé sur cet appareil est signalé.
 */
(function () {
  'use strict';
  const { $, escapeHtml: esc } = window.ACCAD_UI;
  const panel = $('#panel-check');
  if (!panel) return;
  const STORE = 'accad-trace-pro-internal-v2', CHECKED = 'accad-trace-pro-internal-checked-v2';
  const form = $('#check-form'), input = $('#check-code'), output = $('#check-result'), video = $('#check-video'), scanButton = $('#check-scan');
  const torchButton = document.createElement('button'); torchButton.type = 'button'; torchButton.className = 'secondary'; torchButton.id = 'check-torch-btn'; torchButton.textContent = 'Activer la torche'; torchButton.hidden = true; scanButton?.insertAdjacentElement('afterend', torchButton);
  let stopScan = null;

  const read = key => { try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch (_) { return {}; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* stockage plein : sans conséquence */ } };

  // Seules les colonnes utiles sont conservées localement (jamais le QR signé).
  window.addEventListener('accad:sync-success', event => {
    const d = event.detail;
    write(STORE, {
      syncedAt: Date.now(),
      recus: (d.recus || []).map(r => ({ NUMERO_RECU: r.NUMERO_RECU, 'ID DECLARATION': r['ID DECLARATION'], STATUT: r.STATUT, ID_PAIEMENT: r.ID_PAIEMENT })),
      paiements: (d.paiements || []).map(p => ({ 'ID DECLARATION': p['ID DECLARATION'], ID_PAIEMENT: p.ID_PAIEMENT, NUMERO_RECU: p.NUMERO_RECU, MONTANT: p.MONTANT, STATUT: p.STATUT })),
      declarations: (d.declarations || []).map(r => ({ 'ID DECLARATION': r['ID DECLARATION'], STATUT_PAIEMENT: r.STATUT_PAIEMENT, NUMERO_E: r.NUMERO_E }))
    });
  });

  function show(tone, html) { output.className = tone === 'ok' ? 'notice' : tone === 'warn' ? 'notice warn' : 'notice error'; output.innerHTML = html; }

  function check(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    const parsed = window.AccadCore.parsePayload(text);
    const number = (parsed.ok ? parsed.fields.R : text).toUpperCase();
    const data = read(STORE);
    const receipt = (data.recus || []).find(r => String(r.NUMERO_RECU).toUpperCase() === number);
    if (!receipt) { show('bad', '<b>Reçu absent des données synchronisées.</b><br>Synchronisez puis réessayez. S’il est toujours absent, ne délivrez pas le bon.'); return; }
    const payment = (data.paiements || []).find(p => p.ID_PAIEMENT === receipt.ID_PAIEMENT);
    // Le QR final porte le montant TOTAL du dossier (plusieurs paiements possibles) : même règle que le serveur.
    const cents = value => Math.round(Number(value) * 100);
    const total = (data.paiements || []).filter(p => p['ID DECLARATION'] === receipt['ID DECLARATION'] && String(p.STATUT).toUpperCase() === 'CONFIRME')
      .reduce((sum, p) => sum + cents(p.MONTANT), 0);
    if (parsed.ok && (receipt['ID DECLARATION'] !== parsed.fields.D || !payment || (cents(payment.MONTANT) !== cents(parsed.fields.M) && total !== cents(parsed.fields.M)))) {
      show('bad', '<b>QR incohérent avec les données du reçu.</b><br>Ne délivrez pas le bon.'); return;
    }
    if (String(receipt.STATUT).toUpperCase() !== 'ACTIF' || !payment || String(payment.STATUT).toUpperCase() !== 'CONFIRME') {
      show('bad', '<b>Reçu annulé ou paiement non confirmé.</b><br>Ne délivrez pas le bon.'); return;
    }
    const declaration = (data.declarations || []).find(r => r['ID DECLARATION'] === receipt['ID DECLARATION']);
    if (!declaration || String(declaration.STATUT_PAIEMENT).toUpperCase() !== 'PAYE') {
      show('warn', '<b>Paiement incomplet.</b><br>Le bon ne peut pas être délivré tant que le montant attendu n’est pas atteint.'); return;
    }
    const seen = read(CHECKED);
    const before = seen[number];
    seen[number] = before || Date.now();
    write(CHECKED, seen);
    const body = 'Reçu : ' + esc(number) + '<br>Déclaration : ' + esc(receipt['ID DECLARATION']) + (declaration.NUMERO_E ? ' · E.' + esc(declaration.NUMERO_E) : '') +
      '<br><small>Contrôle local : aucune écriture sur le serveur.</small>';
    if (before) show('warn', '<b>Déjà contrôlé sur cet appareil le ' + esc(new Date(before).toLocaleString('fr-FR')) + '.</b><br>' + body);
    else show('ok', '<b>Paiement confirmé.</b><br>' + body);
  }

  form.addEventListener('submit', event => { event.preventDefault(); check(input.value); input.select(); });

  function stopCamera() { if (stopScan) { stopScan(); stopScan = null; } video.hidden = true; scanButton.textContent = 'Scanner le QR'; torchButton.hidden = true; torchButton.disabled = false; torchButton.textContent = 'Activer la torche'; }
  scanButton.addEventListener('click', () => {
    if (stopScan) { stopCamera(); return; }
    video.hidden = false; scanButton.textContent = 'Arrêter le scan';
    stopScan = window.AccadScanner.start(video, text => { input.value = text; stopCamera(); check(text); }, {
      onReady: camera => { torchButton.hidden = false; torchButton.disabled = !camera.hasTorch; torchButton.textContent = camera.hasTorch ? 'Activer la torche' : 'Torche indisponible sur cet appareil'; torchButton.onclick = () => { if (!camera.hasTorch) return; const on = camera.toggleTorch(); torchButton.textContent = on ? 'Éteindre la torche' : 'Activer la torche'; }; },
      onError: error => { stopCamera(); show('bad', 'Caméra indisponible : ' + esc(error.message) + '. Utilisez la saisie manuelle.'); }
    });
  });
})();
