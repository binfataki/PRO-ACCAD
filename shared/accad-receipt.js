/*!
 * ACCAD TRACE PRO — reçu thermique 58 mm (version 8).
 * Mécanisme repris de CENTRAL_ACCAD : UN canvas de 400 px de large, imprimé en image PNG de 51 mm.
 * L'aperçu à l'écran et l'impression utilisent le même canvas : aucun HTML de reçu, aucun SVG.
 * Le contenu du QR reste le payload signé AT1 d'ACCAD PRO.
 * Dépend de : accad-core.js, accad-qr.js (+ vendor/qrcode-generator.js).
 *
 * Champs : numero, idDeclaration, numeroE, montant (montant SIGNÉ du QR), montantAffiche
 * (montant de ce paiement), agent, dateHeure, signature ou qrPayload, partiel, reste, statut.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./accad-core.js'), require('./accad-qr.js'));
  else root.AccadReceipt = factory(root.AccadCore, root.AccadQr);
})(this, function (Core, Qr) {
  'use strict';

  var W = 400;                 // largeur du canvas (51 mm à l'impression)
  var PADX = 16;
  var RIGHT = W - PADX - 40;   // marge droite de CENTRAL_ACCAD : les têtes 58 mm rognent le bord droit
  var QR_SHIFT = 20;           // QR décalé vers la gauche, comme CENTRAL_ACCAD
  var FONT = 'Arial, Helvetica, sans-serif';
  var OFFICIAL_NUMBER = /^(AMI|JOK|HEX|GUI)-\d{8}-\d{6}$/;
  var DEFAULT_LOGO = 'assets/receipt-logo-58mm-compact.png';

  function isSynced(r) {
    return OFFICIAL_NUMBER.test(String(r && r.numero || '')) &&
      ['EN_ATTENTE', 'ERREUR', 'ANNULE'].indexOf(String(r.statut || '').toUpperCase()) < 0;
  }
  function isPartial(r) { return Boolean(r.partiel) || Number(r.reste) > 0; }

  /** QR simple du reçu final. Un partiel n'en reçoit jamais. */
  function payloadOf(r) {
    if (!r || isPartial(r)) return '';
    if (r.qrPayload) {
      var p = Core.parsePayload(r.qrPayload);
      if (p.ok && p.fields.R === r.numero && p.fields.D === r.idDeclaration) return String(r.qrPayload).trim();
    }
    try { return Core.buildPayload({ R: r.numero, A: shortAgency(r.agence), E: r.numeroE, D: r.idDeclaration, M: r.montant, T: r.dateHeure, P: 'F' }); }
    catch (_) { return ''; }
  }

  // Un reçu local doit être visible et imprimable immédiatement. La synchronisation
  // ajoute seulement le QR officiel au reçu final ; elle ne bloque jamais l'aperçu.
  function isPrintable(r) { return Boolean(r && r.numero) && String(r.statut || '').toUpperCase() !== 'ERREUR'; }

  function amountText(value) {
    try { return Core.formatAmount(value) + ' USD'; }
    catch (_) { return Number(value || 0).toFixed(2) + ' USD'; }
  }

  function shortAgency(value) {
    var s = String(value || '—').trim(), key = s.toUpperCase();
    var map = { 'GREEN TRANSPORT LOGISTICS': 'GTL', 'JCL SERVICES': 'JCL', 'KGF SOLUTION': 'KGF', 'TANGANYKA FREIGHT': 'TANGANYKA' };
    return map[key] || s;
  }

  /** Dessine le reçu et retourne la hauteur utilisée. */
  function draw(ctx, r, logo, qr) {
    var y = 18;
    function font(size, weight) { ctx.font = (weight || 'bold') + ' ' + size + 'px ' + FONT; }
    function text(s, x, align) { ctx.textAlign = align; ctx.textBaseline = 'top'; ctx.fillStyle = '#000'; ctx.fillText(s, x, y); }
    /* Découpe par mots, puis par caractères pour les références sans espace. */
    function wrap(s, maxW) {
      var lines = [], line = '';
      String(s).split(' ').forEach(function (word) {
        while (word.length > 1 && ctx.measureText(word).width > maxW) {
          var cut = word.length - 1;
          while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxW) cut--;
          if (line) { lines.push(line); line = ''; }
          lines.push(word.slice(0, cut)); word = word.slice(cut);
        }
        var next = line ? line + ' ' + word : word;
        if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = word; } else line = next;
      });
      if (line) lines.push(line);
      return lines;
    }
    function center(s, size, weight, gap) {
      font(size, weight);
      wrap(s, W - 2 * PADX - 24).forEach(function (l) { text(l, W / 2, 'center'); y += size + (gap === undefined ? 6 : gap); });
    }
    function dashed() { ctx.fillStyle = '#000'; for (var x = PADX; x < W - PADX - 8; x += 12) ctx.fillRect(x, y, 6, 2); y += 14; }
    function row(label, value, size) {
      size = size || 18;
      font(16); var labelWidth = ctx.measureText(label).width; text(label, PADX, 'left');
      font(size); var v = String(value === 0 ? 0 : value || '—');
      if (ctx.measureText(v).width > RIGHT - PADX - labelWidth - 12) y += 22;   // valeur longue : ligne suivante
      wrap(v, RIGHT - PADX).forEach(function (l) { text(l, RIGHT, 'right'); y += size + 6; });
      y += 12;
    }

    var synced = isSynced(r), partial = isPartial(r), payload = payloadOf(r);
    if (logo) { var lw = 260, lh = Math.round(lw * logo.height / logo.width); ctx.drawImage(logo, Math.round((W - lw) / 2), y, lw, lh); y += lh + 8; }
    center('RDC', 26); center('Province du Nord-Kivu', 22, 'normal');
    dashed();
    if (!synced) { center('REÇU PROVISOIRE', 24); center('NON OFFICIEL', 24, 'bold', 8); }
    else if (partial) center('PAIEMENT PARTIEL', 26, 'bold', 8);
    else center('REÇU OFFICIEL', 24, 'bold', 8);
    center('N° ' + (r.numero || '—'), 21, 'bold', 6);
    y += 4; dashed();

    var t = String(r.dateHeure || '');
    var category = String(r.categorie || '').trim().toUpperCase();
    row('AGENCE', shortAgency(r.agence));
    row('ID DÉCLARATION', r.idDeclaration);
    row('N° E', r.numeroE);
    row('CATÉGORIE', r.categorie);
    if (category === 'HOMOGENE' && String(r.description || '').trim()) row('DESCRIPTION', String(r.description).trim());
    row('MONTANT', amountText(r.montantAffiche !== undefined && r.montantAffiche !== null && r.montantAffiche !== '' ? r.montantAffiche : r.montant), 31);
    if (partial) row('RESTE À PAYER', r.reste === '' || r.reste === undefined || r.reste === null ? 'tarif non défini' : amountText(r.reste), 24);
    row('AGENT', r.agent);
    row('SITE', Core.SITES[r.site] || r.site);
    row('DATE', Core.displayDateTime(t) || t);
    dashed();

    if (payload && qr) {
      var n = qr.modules, quiet = 4, mod = Math.max(4, Math.floor(320 / (n + quiet * 2))), side = mod * (n + quiet * 2);
      var x0 = Math.round((W - side) / 2) - Math.min(QR_SHIFT, Math.round((W - side) / 2));
      ctx.fillStyle = '#fff'; ctx.fillRect(x0, y, side, side); ctx.fillStyle = '#000';
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) if (qr.matrix[i][j]) ctx.fillRect(x0 + (j + quiet) * mod, y + (i + quiet) * mod, mod, mod);
      y += side + 10;
      center('À vérifier avec l’application ACCAD.', 18, 'normal', 4);
    } else if (!synced) {
      center(String(r.statut).toUpperCase() === 'ERREUR' ? 'Refusé par le serveur.' : 'En attente de synchronisation.', 19, 'normal', 4);
      center('Ne vaut pas reçu.', 19, 'bold', 4);
    } else if (partial) {
      center('QR disponible sur le reçu final.', 18, 'normal', 4);
    } else {
      center('QR indisponible sur cet appareil.', 18, 'normal', 4);
    }
    return y + 26;
  }

  var logos = {};
  function loadLogo(url) {
    if (!logos[url]) logos[url] = new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { delete logos[url]; resolve(null); };
      img.src = url;
    });
    return logos[url];
  }

  /** Construit le canvas du reçu (hauteur mesurée sur un premier canvas, comme CENTRAL_ACCAD). */
  function render(r, options) {
    var url = (options && options.logoUrl) || DEFAULT_LOGO;
    return loadLogo(new URL(url, document.baseURI).href).then(function (logo) {
      var payload = payloadOf(r), qr = payload ? Qr.build(payload, { ecc: 'M' }) : null;
      function make(h) { var c = document.createElement('canvas'); c.width = W; c.height = h; return c; }
      var height = Math.ceil(draw(make(4000).getContext('2d'), r, logo, qr));
      var canvas = make(height), ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, height);
      draw(ctx, r, logo, qr);
      canvas.accadReceipt = r;
      return canvas;
    });
  }

  /** Affiche le canvas dans la page. C'est ce même canvas qu'il faut passer à print(). */
  function show(r, container, options) {
    return render(r, options).then(function (canvas) {
      canvas.className = 'receipt-canvas';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Reçu ' + r.numero);
      container.innerHTML = '';
      container.appendChild(canvas);
      return canvas;
    });
  }

  /** Imprime le canvas : une image PNG de 51 mm dans un iframe, sur une page de 58 mm. */
  function print(canvas) {
    return new Promise(function (resolve, reject) {
      if (!canvas || !canvas.accadReceipt || !isPrintable(canvas.accadReceipt)) {
        reject(new Error('Le reçu n’est pas disponible pour l’impression.'));
        return;
      }
      var src = canvas.toDataURL('image/png');
      var frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      document.body.appendChild(frame);
      var doc = frame.contentWindow.document;
      doc.open();
      doc.write('<!doctype html><html><head><meta charset="utf-8"><title>Reçu ' + canvas.accadReceipt.numero + '</title>' +
        '<style>@page{size:58mm auto;margin:0}html,body{width:51mm;margin:0 auto;padding:0;background:#fff}img{display:block;width:51mm;height:auto}</style>' +
        '</head><body><img alt="Reçu" src="' + src + '"></body></html>');
      doc.close();
      var img = doc.querySelector('img');
      var go = function () {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        /* Pas de suppression sur « afterprint » : Android l'émet avant la fin du travail d'impression. */
        setTimeout(function () { frame.remove(); }, 60000);
        resolve();
      };
      if (img.complete) go(); else img.onload = go;
    });
  }

  return { render: render, show: show, print: print, draw: draw, payloadOf: payloadOf, isPrintable: isPrintable, isSynced: isSynced };
});
