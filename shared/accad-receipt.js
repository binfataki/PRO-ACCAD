/*!
 * ACCAD TRACE PRO — rendu et impression du reçu de contribution (58 mm).
 * Dépend de : accad-core.js, accad-qr.js (+ vendor/qrcode-generator.js).
 *
 * Objet reçu attendu (fourni par le SERVEUR après confirmation du paiement) :
 * {
 *   numero:'AMI-20261220-000123', idDeclaration:'KAS-2026-004521', numeroE:'E-118842',
 *   montant:'25.00', agence:'…', plaque:'…' (facultatif), agent:'…',
 *   dateHeure:'20261220T143205', site:'AMI'|'JOK'|'HEX'|'GUI',
 *   signature:'XXXXXXXXXXXXXXXXXXXX'          // 20 caractères base32, calculée côté serveur
 * }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./accad-core.js'), require('./accad-qr.js'));
  else root.AccadReceipt = factory(root.AccadCore, root.AccadQr);
})(this, function (Core, Qr) {
  'use strict';

  var DEFAULTS = {
    logoUrl: 'assets/receipt-logo-58mm-compact.png',
    cssUrls: ['css/receipt.css', 'css/receipt-thermal.css'],
    qrEcc: 'M',
    qrMaxDots: 300
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /** Échappe puis autorise un retour à la ligne après - / . _ (numéros longs sur 2 lignes). */
  function breakable(s) { return esc(s).replace(/([-\/._])/g, '$1<wbr>'); }

  function payloadOf(r) {
    return Core.buildPayload({ R: r.numero, D: r.idDeclaration, M: r.montant, T: r.dateHeure }, r.signature);
  }

  function row(label, valueHtml, cls) {
    return '<div class="recu-ligne"><dt>' + esc(label) + '</dt><dd' + (cls ? ' class="' + cls + '"' : '') + '>' + valueHtml + '</dd></div>';
  }

  /** Retourne le HTML complet du reçu (un seul bloc <article>, sans <table>). */
  function render(r, options) {
    var o = Object.assign({}, DEFAULTS, options || {});
    var f;
    try {
      f = Core.normalizeFields({ R: r.numero, D: r.idDeclaration, M: r.montant, T: r.dateHeure });
    } catch (_) {
      /* Aperçu local avant synchronisation : il est visible, mais ne peut pas être signé ni validé. */
      f = { R: String(r.numero || 'EN ATTENTE'), D: String(r.idDeclaration || ''), M: Number(r.montant || 0).toFixed(2), T: '' };
    }
    var hasQr = Boolean(r.signature && String(r.signature).trim());
    var qr = hasQr ? Qr.build(payloadOf(r), { ecc: o.qrEcc, maxDots: o.qrMaxDots }) : null;
    var siteLabel = Core.SITES[r.site] || r.site;
    var rows = '' +
      row('Reçu N°', breakable(f.R), 'recu-fort') +
      row('ID déc', breakable(f.D)) +
      row('N° E', breakable(r.numeroE)) +
      row('Catégorie', esc(r.categorie || '')) +
      (r.description && String(r.description).trim() ? row('Description', breakable(String(r.description).trim())) : '') +
      row('Montant', esc(f.M) + ' USD', 'recu-fort') +
      row('Agence', esc(r.agence)) +
      (r.plaque && String(r.plaque).trim() ? row('Plaque', breakable(String(r.plaque).trim())) : '') +
      row('Agent', esc(r.agent)) +
      row('Date', esc(Core.displayDateTime(f.T))) +
      row('Site', esc(siteLabel));

    return '<article class="recu" aria-label="Reçu de contribution">' +
      '<header class="recu-entete">' +
        '<img class="recu-logo" src="' + esc(o.logoUrl) + '" alt="ACCAD">' +
        '<p>RDC</p><p>Province du Nord-Kivu</p>' +
        '<p class="recu-contribution">Contribution ACCAD</p>' +
        '<p>Bureau de Kasindi — 617B</p>' +
      '</header>' +
      '<h1 class="recu-titre">REÇU DE CONTRIBUTION</h1>' +
      '<dl class="recu-corps">' + rows + '</dl>' +
      (hasQr ? '<div class="recu-qr" style="--qr-mm:' + qr.mm + '">' + qr.svg + '</div>' : '<div class="recu-partiel">' + (r.statut === 'EN_ATTENTE' ? 'PAIEMENT EN ATTENTE' : 'PAIEMENT PARTIEL') + '<br><small>' + (r.reste !== '' && r.reste !== undefined && r.reste !== null ? 'Reste à payer : ' + esc(r.reste) + ' USD' : 'Reste à payer : tarif non défini') + '</small><br><small>QR disponible sur le reçu final</small></div>') +
      '<p class="recu-check">À vérifier avec l’application ACCAD</p>' +
      '<div class="recu-cut-space" aria-hidden="true"></div>' +
    '</article>';
  }

  /** Page HTML autonome (pour iframe d'impression ou aperçu). */
  function documentHtml(r, options) {
    var o = Object.assign({}, DEFAULTS, options || {});
    var base = (typeof document !== 'undefined') ? document.baseURI : '';
    var links = o.cssUrls.map(function (u) {
      return '<link rel="stylesheet" href="' + esc(base ? new URL(u, base).href : u) + '">';
    }).join('');
    var logo = base ? new URL(o.logoUrl, base).href : o.logoUrl;
    return '<!doctype html><html lang="fr"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title></title>' +
      links + '</head><body class="recu-page">' + render(r, Object.assign({}, o, { logoUrl: logo })) + '</body></html>';
  }

  /**
   * Chrome/Edge/Android ignorent « @page { size: 58mm auto } » : on mesure donc la hauteur réelle du reçu
   * (en mm d'impression, 1 u = 1 mm) et on fixe « @page { size: 58mm <hauteur>mm } ». Papier continu, aucune page blanche.
   */
  function fitPageToReceipt(win) {
    var doc = win.document, tmp = doc.createElement('style');
    tmp.textContent = '.recu{--u:1mm !important;border:0 !important;padding:1mm 0 8mm !important}';
    doc.head.appendChild(tmp);
    var mm = Math.ceil(doc.querySelector('.recu').getBoundingClientRect().height * 25.4 / 96) + 1;
    tmp.textContent = '@page{size:58mm ' + mm + 'mm;margin:0}';
    return mm;
  }

  /* Rendu thermique rasterisé, repris du moteur CENTRAL_ACCAD/ACCAD_TRACE.
     Le même bitmap est envoyé à l'imprimante mobile : pas de reflow HTML, pas de QR disséqué. */
  function image(url) {
    return new Promise(function (resolve) { var im = new Image(); im.onload = function () { resolve(im); }; im.onerror = function () { resolve(null); }; im.src = url; });
  }
  function thermalCanvas(r, options) {
    options = options || {};
    var W = 400, pad = 16, font = 'Arial, Helvetica, sans-serif';
    var f;
    try { f = Core.normalizeFields({ R: r.numero, D: r.idDeclaration, M: r.montant, T: r.dateHeure }); }
    catch (_) { f = { R: String(r.numero || 'EN ATTENTE'), D: String(r.idDeclaration || ''), M: Number(r.montant || 0).toFixed(2), T: '' }; }
    /* Le contenu reste celui d'ACCAD PRO. Seul le dessin thermique est repris
       de l'ancien moteur pour éviter le QR fragmenté à l'impression. */
    var hasQr = Boolean(r.signature && String(r.signature).trim()), qr = hasQr ? Qr.build(payloadOf(r), { ecc: options.qrEcc || DEFAULTS.qrEcc, maxDots: 300 }) : null;
    var logoUrl = options.logoUrl || DEFAULTS.logoUrl;
    var logoAbs = (typeof document !== 'undefined') ? new URL(logoUrl, document.baseURI).href : logoUrl;
    return Promise.all([image(logoAbs)]).then(function (imgs) {
      var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'); canvas.width = W; canvas.height = 1800;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, canvas.height); ctx.fillStyle = '#000'; ctx.textBaseline = 'top';
      var y = 18;
      function center(s, size, weight, gap) { ctx.font = (weight || 'normal') + ' ' + size + 'px ' + font; ctx.textAlign = 'center'; ctx.fillText(String(s || ''), W / 2, y); y += size + (gap === undefined ? 5 : gap); }
      function line() { for (var x = pad; x < W - pad; x += 12) ctx.fillRect(x, y, 6, 2); y += 14; }
      function wrap(s, size, weight, max) { ctx.font = (weight || 'bold') + ' ' + size + 'px ' + font; var words = String(s || '').split(/\s+/), rows = [], cur = ''; words.forEach(function (w) { var next = cur ? cur + ' ' + w : w; if (ctx.measureText(next).width > max && cur) { rows.push(cur); cur = w; } else cur = next; }); if (cur) rows.push(cur); return rows; }
      if (imgs[0]) { var h = 108, w = Math.round(h * imgs[0].width / imgs[0].height); ctx.drawImage(imgs[0], (W - w) / 2, y, w, h); y += h + 8; }
      center('RDC', 24, 'bold'); center('Province du Nord-Kivu', 21, 'bold'); center('Contribution ACCAD', 21, 'bold'); center('Bureau de Kasindi — 617B', 20, 'bold', 8); line(); center('REÇU DE CONTRIBUTION', 23, 'bold', 8);
      wrap('Reçu N° ' + f.R, 20, 'bold', W - 2 * pad - 24).forEach(function (s) { center(s, 20, 'bold', 2); }); y += 5; line();
      function row(label, value, big) { ctx.textAlign = 'left'; ctx.font = 'bold ' + (big ? 18 : 16) + 'px ' + font; ctx.fillText(label, pad, y); ctx.textAlign = 'right'; ctx.font = 'bold ' + (big ? 25 : 17) + 'px ' + font; var rows = wrap(value, big ? 25 : 17, 'bold', W - 150); if (rows.length === 1) ctx.fillText(rows[0], W - pad, y); else { ctx.textAlign = 'left'; rows.forEach(function (s, i) { ctx.fillText(s, 150, y + i * (big ? 28 : 21)); }); } y += Math.max(big ? 54 : 32, rows.length * (big ? 28 : 21)); }
      row('Reçu N°', f.R); row('ID déc', f.D); row('N° E', r.numeroE); row('Catégorie', r.categorie); if (r.description) row('Description', r.description); row('Montant', f.M + ' USD', true); row('Agence', r.agence); row('Agent', r.agent); row('Date', Core.displayDateTime(f.T)); row('Site', Core.SITES[r.site] || r.site);
      line();
      if (hasQr && qr) {
        var quiet = 4, moduleDots = qr.moduleDots, side = (qr.modules + quiet * 2) * moduleDots;
        var qx = Math.round((W - side) / 2), qy = y;
        ctx.fillStyle = '#fff'; ctx.fillRect(qx, qy, side, side); ctx.fillStyle = '#000';
        for (var qrRow = 0; qrRow < qr.modules; qrRow++) for (var qrCol = 0; qrCol < qr.modules; qrCol++) {
          if (qr.matrix[qrRow][qrCol]) ctx.fillRect(qx + (qrCol + quiet) * moduleDots, qy + (qrRow + quiet) * moduleDots, moduleDots, moduleDots);
        }
        y += side + 12; center('À vérifier avec l’application ACCAD', 17, 'bold', 18);
      }
      else { center(r.statut === 'EN_ATTENTE' ? 'PAIEMENT EN ATTENTE' : 'PAIEMENT PARTIEL', 20, 'bold', 5); center('Reste à payer : ' + (r.reste !== '' && r.reste !== undefined ? r.reste + ' USD' : 'tarif non défini'), 15, 'normal', 5); center('QR disponible sur le reçu final', 15, 'normal', 18); center('À vérifier avec l’application ACCAD', 16, 'bold', 18); }
      var out = document.createElement('canvas'); out.width = W; out.height = Math.max(1, Math.ceil(y + 30)); out.getContext('2d').drawImage(canvas, 0, 0); return out;
    });
  }

  /**
   * Imprime via un iframe invisible : l'interface de la PWA n'est jamais imprimée.
   * @returns {Promise<void>} résolu quand la boîte d'impression est lancée.
   */
  function print(r, options) {
    return new Promise(function (resolve, reject) {
      if (r && (r.statut === 'EN_ATTENTE' || /^LOCAL-/i.test(String(r.numero || '')))) {
        reject(new Error('Le reçu officiel n’est pas encore synchronisé. Impression bloquée.'));
        return;
      }
      thermalCanvas(r, options).then(function (canvas) {
        var frame = document.createElement('iframe');
        frame.setAttribute('aria-hidden', 'true');
        /* Même stratégie que CENTRAL_ACCAD/ACCAD_TRACE : l'imprimante ne reçoit
           qu'une image de 400 px, jamais le HTML qui peut se réorganiser sur Android. */
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:1;background:#fff';
        var cleaned = false;
        function cleanup() { if (!cleaned) { cleaned = true; setTimeout(function () { frame.remove(); }, 500); } }
        document.body.appendChild(frame);
        try {
          var doc = frame.contentWindow.document;
          var data = canvas.toDataURL('image/png');
          doc.open();
          doc.write('<!doctype html><html><head><meta charset="utf-8"><style>' +
            '@page{size:58mm auto;margin:0}' +
            'html,body{width:51mm;margin:0 auto;padding:0;background:#fff}' +
            'img{display:block;width:51mm;height:auto}' +
            '</style></head><body><img id="receipt" src="' + data + '"></body></html>');
          doc.close();
          var img = doc.getElementById('receipt');
          var doPrint = function () {
            setTimeout(function () {
              frame.contentWindow.addEventListener('afterprint', cleanup);
              frame.contentWindow.focus();
              frame.contentWindow.print();
              resolve();
              setTimeout(cleanup, 120000);
            }, 120);
          };
          if (img.complete) doPrint(); else { img.onload = doPrint; img.onerror = doPrint; }
        } catch (e) { cleanup(); reject(e); }
      }).catch(reject);
    });
  }

  return { render: render, documentHtml: documentHtml, print: print, payloadOf: payloadOf, fitPageToReceipt: fitPageToReceipt };
});
