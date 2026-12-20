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
      var frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      /* Android/Chrome imprime mal un iframe srcdoc invisible. On utilise une vraie
         page autonome, comme ACCAD_PERCEPTION, placée hors écran mais réellement rendue. */
      frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:58mm;height:1000mm;border:0;opacity:1;background:#fff';
      var cleaned = false;
      function cleanup() { if (!cleaned) { cleaned = true; setTimeout(function () { frame.remove(); }, 500); } }
      function prepareAndPrint() {
        var w = frame.contentWindow;
        var imgs = Array.prototype.slice.call(w.document.images);
        Promise.all(imgs.map(function (im) {
          return im.complete ? 0 : new Promise(function (ok) { im.onload = im.onerror = ok; });
        })).then(function () {
          /* Laisser le navigateur mobile appliquer les polices et calculer le QR avant mesure. */
          setTimeout(function () {
            try { fitPageToReceipt(w); } catch (e) { reject(e); return; }
            w.addEventListener('afterprint', cleanup);
            w.focus();
            w.print();
            resolve();
            setTimeout(cleanup, 120000);
          }, 120);
        }).catch(reject);
      }
      document.body.appendChild(frame);
      /* document.write est mieux supporté par le moteur d'impression Android que srcdoc. */
      try {
        var doc = frame.contentWindow.document;
        doc.open();
        doc.write(documentHtml(r, options));
        doc.close();
        setTimeout(prepareAndPrint, 50);
      } catch (e) { cleanup(); reject(e); }
    });
  }

  return { render: render, documentHtml: documentHtml, print: print, payloadOf: payloadOf, fitPageToReceipt: fitPageToReceipt };
});
