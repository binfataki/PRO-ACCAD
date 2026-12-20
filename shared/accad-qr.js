/*!
 * ACCAD TRACE PRO — génération du QR en SVG net (hors ligne).
 * Dépend de vendor/qrcode-generator.js (MIT) chargé avant ce fichier.
 *
 * Principe thermique : 1 point d'imprimante = 0,125 mm (203 dpi).
 * Chaque module du QR vaut un NOMBRE ENTIER de points (3 à 6) -> aucun flou.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./../vendor/qrcode-generator.js'));
  else root.AccadQr = factory(root.qrcode);
})(this, function (qrcode) {
  'use strict';
  var DOT_MM = 0.125;
  var QUIET = 4; // zone blanche (en modules) intégrée au SVG

  /**
   * @param {string} text   payload AT1|...
   * @param {{ecc?:string, maxDots?:number}} opt  ecc: 'L'|'M'|'Q' (défaut 'M'), maxDots: largeur max en points (défaut 300)
   * @returns {{svg:string, modules:number, moduleDots:number, dots:number, mm:number}}
   */
  function build(text, opt) {
    opt = opt || {};
    if (typeof qrcode !== 'function') throw new Error('qrcode-generator non chargé');
    var qr = qrcode(0, opt.ecc || 'M');
    qr.addData(String(text), 'Byte');
    qr.make();
    var n = qr.getModuleCount();
    var total = n + 2 * QUIET;
    var moduleDots = Math.max(3, Math.min(6, Math.floor((opt.maxDots || 300) / total)));
    var dots = total * moduleDots;
    var matrix = [];
    for (var mr = 0; mr < n; mr++) {
      matrix[mr] = [];
      for (var mc = 0; mc < n; mc++) matrix[mr][mc] = qr.isDark(mr, mc);
    }
    var d = '';
    for (var r = 0; r < n; r++) {
      var c = 0;
      while (c < n) {
        if (qr.isDark(r, c)) {
          var start = c;
          while (c < n && qr.isDark(r, c)) c++;
          d += 'M' + (start + QUIET) + ' ' + (r + QUIET) + 'h' + (c - start) + 'v1h-' + (c - start) + 'z';
        } else c++;
      }
    }
    var svg = '<svg class="recu-qr-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total +
      '" shape-rendering="crispEdges" role="img" aria-label="QR code du reçu">' +
      '<rect width="' + total + '" height="' + total + '" fill="#fff"/>' +
      '<path d="' + d + '" fill="#000"/></svg>';
    return { svg: svg, modules: n, matrix: matrix, moduleDots: moduleDots, dots: dots, mm: Math.round(dots * DOT_MM * 100) / 100 };
  }
  return { build: build, DOT_MM: DOT_MM };
});
