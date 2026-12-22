/*!
 * ACCAD TRACE PRO — noyau commun du reçu de contribution (format QR « AT1 »)
 * Fichier UNIVERSEL : navigateur (PWA), Google Apps Script (V8) et Node (tests).
 * Ce fichier ne contient AUCUN secret. La signature ne peut être calculée que
 * côté serveur, en injectant la fonction HMAC et le secret.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AccadCore = factory();
})(this, function () {
  'use strict';

  var VERSION = 'AT1';
  var SIGNATURE_BYTES = 12;            // 96 bits -> 20 caractères base32
  var MAX_PAYLOAD_LENGTH = 160;
  var UTC_OFFSET_MINUTES = 120;        // Nord-Kivu : CAT = UTC+2, sans heure d'été

  var SITES = {
    AMI: 'Amicongo',
    JOK: 'Jokas',
    HEX: 'Hors entrepôt',
    GUI: 'Guichet'
  };

  var RE_R = /^(AMI|JOK|HEX|GUI)-\d{8}-\d{6}$/;
  var RE_D = /^[A-Za-z0-9][A-Za-z0-9\/._-]{2,39}$/;
  var RE_M = /^\d{1,7}\.\d{2}$/;
  var RE_T = /^\d{8}T\d{6}$/;
  var RE_S = /^[A-Z2-7]{20}$/;
  var RE_A = /^[A-Za-z0-9_-]{1,24}$/;
  var RE_E = /^[0-9]{1,20}$/;

  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }

  /** Montant -> "25.00" (2 décimales, point). Refuse <= 0, > 9 999 999.99 et plus de 2 décimales. */
  function formatAmount(value) {
    var s = String(value).trim().replace(',', '.');
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) throw new Error('MONTANT_INVALIDE');
    var parts = s.split('.');
    var out = parts[0].replace(/^0+(?=\d)/, '') + '.' + ((parts[1] || '') + '00').slice(0, 2);
    if (Number(out) <= 0) throw new Error('MONTANT_INVALIDE');
    return out;
  }

  /** Date -> "20261220T143205" (heure locale de Kasindi, UTC+2). */
  function formatTimestamp(date, offsetMinutes) {
    var off = (offsetMinutes === undefined ? UTC_OFFSET_MINUTES : offsetMinutes) * 60000;
    var d = new Date(date.getTime() + off);
    return pad(d.getUTCFullYear(), 4) + pad(d.getUTCMonth() + 1, 2) + pad(d.getUTCDate(), 2) + 'T' +
           pad(d.getUTCHours(), 2) + pad(d.getUTCMinutes(), 2) + pad(d.getUTCSeconds(), 2);
  }

  /** "20261220T143205" -> "20/12/2026 14:32:05" */
  function displayTimestamp(t) {
    if (!RE_T.test(t)) return '';
    return t.substr(6, 2) + '/' + t.substr(4, 2) + '/' + t.substr(0, 4) + ' ' +
           t.substr(9, 2) + ':' + t.substr(11, 2) + ':' + t.substr(13, 2);
  }

  /** "20261220T143205" -> "20/12/2026" pour l'affichage du reçu. */
  function displayDate(t) {
    if (!RE_T.test(t)) return '';
    return t.substr(6, 2) + '/' + t.substr(4, 2) + '/' + t.substr(0, 4);
  }
  function displayDateTime(t) {
    if (!RE_T.test(t)) return '';
    return displayDate(t) + ' ' + t.substr(9, 2) + ':' + t.substr(11, 2);
  }

  /** Valide et normalise les 4 champs signés. Lève une Error avec un code. */
  function normalizeFields(f) {
    var out = {
      R: String(f.R || '').trim(), A: String(f.A || '').trim(), E: String(f.E || '').trim(), P: String(f.P || '').trim(),
      D: String(f.D || '').trim(),
      M: formatAmount(f.M),
      T: String(f.T || '').trim()
    };
    if (!RE_R.test(out.R)) throw new Error('NUMERO_RECU_INVALIDE');
    if (!RE_D.test(out.D)) throw new Error('ID_DECLARATION_INVALIDE');
    if (!RE_T.test(out.T)) throw new Error('DATE_INVALIDE');
    if (out.A || out.E || out.P) { if (!RE_A.test(out.A) || !RE_E.test(out.E) || out.P !== 'F') throw new Error('QR_FINAL_INVALIDE'); }
    return out;
  }

  /** Ancienne signature conservée uniquement pour lire les anciens QR. */
  function canonical(f) {
    return VERSION + '|' + f.R + '|' + f.D + '|' + f.M + '|' + f.T;
  }

  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function base32(bytes) {
    var bits = 0, value = 0, out = '';
    for (var i = 0; i < bytes.length; i++) {
      value = (value << 8) | (bytes[i] & 255);
      bits += 8;
      while (bits >= 5) { out += B32.charAt((value >>> (bits - 5)) & 31); bits -= 5; }
      value &= (1 << bits) - 1;
    }
    if (bits > 0) out += B32.charAt((value << (5 - bits)) & 31);
    return out;
  }

  /**
   * Calcule S. SERVEUR UNIQUEMENT.
   * hmacSha256(secret, message) doit renvoyer un tableau d'octets (0..255).
   */
  function computeSignature(hmacSha256, secret, fields) {
    var f = normalizeFields(fields);
    var mac = hmacSha256(secret, canonical(f));
    return base32(Array.prototype.slice.call(mac, 0, SIGNATURE_BYTES));
  }

  function buildPayload(fields, signature) {
    var f = normalizeFields(fields);
    if (f.A || f.E || f.P) return VERSION + '|R:' + f.R + '|A:' + f.A + '|E:' + f.E + '|D:' + f.D + '|M:' + f.M + '|T:' + f.T + '|P:' + f.P;
    if (!RE_S.test(String(signature))) throw new Error('SIGNATURE_INVALIDE');
    return VERSION + '|R:' + f.R + '|D:' + f.D + '|M:' + f.M + '|T:' + f.T + '|S:' + signature;
  }

  function buildReferencePayload(fields) {
    var r = String(fields.R || '').trim(), d = String(fields.D || '').trim(), e = String(fields.E || '').trim(), t = String(fields.T || '').trim();
    if (!RE_R.test(r)) throw new Error('NUMERO_RECU_INVALIDE');
    if (!RE_D.test(d)) throw new Error('ID_DECLARATION_INVALIDE');
    if (!RE_E.test(e)) throw new Error('NUMERO_E_INVALIDE');
    if (!RE_T.test(t)) throw new Error('DATE_INVALIDE');
    return 'R:' + r + '|D:' + d + '|E:' + e + '|T:' + t;
  }

  /**
   * Lecture stricte. Renvoie { ok:true, fields:{R,D,M,T}, S } ou { ok:false, code }.
   * Codes : FORMAT_INVALIDE, VERSION_NON_SUPPORTEE.
   */
  function parsePayload(text) {
    var s = String(text == null ? '' : text).trim();
    if (!s || s.length > MAX_PAYLOAD_LENGTH) return { ok: false, code: 'FORMAT_INVALIDE' };
    var parts = s.split('|');
    // Nouveau QR minimal sans marqueur : R, D, E et T uniquement.
    if (parts.length === 4 && parts[0].indexOf('R:') === 0 && parts[1].indexOf('D:') === 0 && parts[2].indexOf('E:') === 0 && parts[3].indexOf('T:') === 0) {
      var reference = {};
      [['R', 0], ['D', 1], ['E', 2], ['T', 3]].forEach(function (entry) { reference[entry[0]] = parts[entry[1]].substring(2); });
      if (!RE_R.test(reference.R) || !RE_D.test(reference.D) || !RE_E.test(reference.E) || !RE_T.test(reference.T)) return { ok: false, code: 'FORMAT_INVALIDE' };
      return { ok: true, fields: reference, S: '', version: '', simple: true, reference: true };
    }
    if (parts[0] !== VERSION) {
      return { ok: false, code: /^AT\d+$/.test(parts[0]) ? 'VERSION_NON_SUPPORTEE' : 'FORMAT_INVALIDE' };
    }
    var reference = false;
    var extended = parts.length === 8;
    if (parts.length !== (extended ? 8 : (reference ? 5 : 6))) return { ok: false, code: 'FORMAT_INVALIDE' };
    var keys = extended ? ['R', 'A', 'E', 'D', 'M', 'T', 'P'] : (reference ? ['R', 'D', 'E', 'T'] : ['R', 'D', 'M', 'T', 'S']), v = {};
    for (var i = 0; i < keys.length; i++) {
      var p = parts[i + 1];
      if (p.charAt(0) !== keys[i] || p.charAt(1) !== ':') return { ok: false, code: 'FORMAT_INVALIDE' };
      v[keys[i]] = p.substring(2);
    }
    if (!RE_R.test(v.R) || (extended && (!RE_A.test(v.A) || !RE_E.test(v.E) || v.P !== 'F')) || !RE_D.test(v.D) || (reference && !RE_E.test(v.E)) || (!reference && !extended && (!RE_M.test(v.M) || !RE_S.test(v.S))) || (extended && !RE_M.test(v.M)) || !RE_T.test(v.T)) {
      return { ok: false, code: 'FORMAT_INVALIDE' };
    }
    return { ok: true, fields: extended ? { R: v.R, A: v.A, E: v.E, D: v.D, M: v.M, T: v.T, P: v.P } : (reference ? { R: v.R, D: v.D, E: v.E, T: v.T } : { R: v.R, D: v.D, M: v.M, T: v.T }), S: extended || reference ? '' : v.S, version: parts[0], simple: extended || reference, reference: reference };
  }

  /** Comparaison en temps constant de deux chaînes. */
  function safeEqual(a, b) {
    a = String(a); b = String(b);
    var diff = a.length ^ b.length;
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    }
    return diff === 0;
  }

  /** Liste les champs (D, M, T) qui diffèrent entre deux jeux de champs. */
  function diffFields(a, b) {
    var out = [];
    ['D', 'M', 'T'].forEach(function (k) { if (String(a[k]) !== String(b[k])) out.push(k); });
    return out;
  }

  return {
    VERSION: VERSION, SITES: SITES, UTC_OFFSET_MINUTES: UTC_OFFSET_MINUTES,
    formatAmount: formatAmount, formatTimestamp: formatTimestamp, displayTimestamp: displayTimestamp, displayDate: displayDate, displayDateTime: displayDateTime,
    normalizeFields: normalizeFields, canonical: canonical, base32: base32,
    computeSignature: computeSignature, buildPayload: buildPayload, buildReferencePayload: buildReferencePayload, parsePayload: parsePayload,
    safeEqual: safeEqual, diffFields: diffFields
  };
});
