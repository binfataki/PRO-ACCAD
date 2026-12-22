#!/usr/bin/env node
/* Génère index.html, manifest.json et sw.js des 6 espaces à partir d'UNE définition.
 * Usage : node tools/build-pages.js   (aucune dépendance) */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');

const PAYMENT = [
  { dir: 'paiement-amicongo', service: '617B001', label: 'Amicongo', scope: 'SITE' },
  { dir: 'paiement-jokas', service: '617B002', label: 'Jokas', scope: 'SITE' },
  { dir: 'paiement-hors-entrepot', service: '617B000', label: 'Hors entrepôt', scope: 'SITE' },
  { dir: 'paiement-guichet', service: 'GUICHET', label: 'Guichet', scope: 'GENERAL' }
];
const VERIFICATION = [
  { dir: 'verification-kasindi', location: 'KASINDI', label: 'Kasindi' },
  { dir: 'verification-cinq', location: 'CINQ', label: 'Cinq' }
];

const head = (title) => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#0d3155">
<link rel="manifest" href="manifest.json">
<link rel="icon" href="../assets/favicon.png">
<link rel="apple-touch-icon" href="../assets/apple-touch-icon.png">
<link rel="stylesheet" href="../shared/styles.css">
<link rel="stylesheet" href="../shared/app.css">
<link rel="stylesheet" href="../shared/redesign.css?v=34">
<title>${title}</title>
</head>`;

// Le magasin local doit être chargé avant session.js : une connexion hors ligne
// doit pouvoir vérifier l'agent dans IndexedDB sans appeler l'API.
const core = ['config', 'api', 'ui', 'offline-store', 'session'].map(f => `<script src="../shared/${f}.js?v=41"></script>`).join('\n');

function paymentPage(p) {
  return `${head('ACCAD TRACE PRO · Paiement ' + p.label)}
<body data-app="payment" data-service="${p.service}" data-label="${p.label}" data-scope="${p.scope}">
<header class="top"><div class="brand" data-brand></div><span>PAIEMENT · ${p.label.toUpperCase()}</span>
<nav class="app-tabs" aria-label="Navigation de l’espace paiement">
<button type="button" data-goto="panel-pay">Paiement</button>
<button type="button" data-goto="panel-receipt">Reçu</button>
<button type="button" data-goto="panel-history">Historique</button>
<button type="button" data-goto="panel-deposit">Dépôt</button>
</nav></header>
<main class="wrap">
<section class="panel" id="panel-pay">
<h1>Enregistrer un paiement</h1>
<p class="muted">Recherchez la déclaration par son numéro E, sélectionnez-la, puis confirmez.</p>
<form id="form" novalidate>
<label class="field">Numéro E<input id="e-filter" inputmode="numeric" autocomplete="off" placeholder="Chiffres du numéro E"></label>
<div class="payment-order-toggle" role="group" aria-label="Filtrer les déclarations"><button type="button" id="show-open" class="secondary active">Non payés / partiels</button><button type="button" id="show-paid" class="secondary">Payés</button></div>
<div id="results"></div>
<div id="selection"></div>
<label class="field">Montant (USD)<input id="amount" name="amount" inputmode="decimal" autocomplete="off"><small class="muted">Proposé : le reste à payer. Modifiez-le pour un paiement partiel.</small></label>
<div class="actions"><button type="submit" id="pay-btn">Confirmer le paiement</button><button type="button" class="secondary" id="sync-btn">Synchroniser</button></div>
</form>
<div data-status></div>
</section>

<section class="panel" id="panel-receipt"><h2>Dernier reçu</h2><div id="receipt" class="muted">Aucun reçu dans cette session.</div></section>

<section class="panel" id="panel-history"><h2>Mes paiements</h2>
<div class="summary"><div><small>Aujourd’hui</small><b id="today-total">0.00 USD</b></div><div><small>Opérations</small><b id="today-count">0</b></div></div>
<div id="history-list" class="payment-history-list"></div></section>

<section class="panel" id="panel-deposit"><h2>Dépôt de caisse</h2>
<p class="muted">Déclarez la somme remise à l’agent dépôt. Il confirmera la réception.</p>
<div id="deposit-receiver" class="notice">Chargement…</div>
<form id="deposit-form"><label class="field">Montant remis (USD)<input name="depositAmount" inputmode="decimal" required></label><button>Enregistrer le dépôt</button></form>
<div id="deposit-status"></div><div id="deposit-list"></div>
<div id="deposit-confirm" hidden><h3>Confirmer la réception</h3><p class="muted">L’agent déposant vous remet l’application. Vérifiez le montant, saisissez vos identifiants, puis confirmez.</p><div id="deposit-pending-summary" class="notice"></div><label class="field">ID agent dépôt<input id="deposit-agent-id" autocomplete="off" autocapitalize="characters"></label><label class="field">Code agent dépôt<input id="deposit-agent-code" type="password" autocomplete="off"></label><button type="button" id="confirm-deposit">Confirmer la réception</button><div id="confirm-status"></div></div>
</section>
</main>
${core}
<script src="../shared/vendor/qrcode-generator.js?v=35"></script>
<script src="../shared/accad-core.js?v=35"></script>
<script src="../shared/accad-qr.js?v=35"></script>
<script src="../shared/accad-receipt.js?v=35"></script>
<script src="../shared/vendor/jsQR.js?v=35"></script>
<script src="../shared/accad-scanner.js?v=35"></script>
<script src="../shared/payment.js?v=35"></script>
<script src="../shared/deposit.js?v=35"></script>
</body>
</html>
`;
}

function verificationPage(v) {
  return `${head('ACCAD TRACE PRO · Vérification ' + v.label)}
<body data-app="verification" data-location="${v.location}">
<header class="top"><div class="brand" data-brand></div><span>VÉRIFICATION · ${v.label.toUpperCase()}</span><nav class="verification-top-tabs" hidden aria-label="Navigation de la vérification"><button type="button" data-verification-panel="verification-panel-form">Vérification</button><button type="button" data-verification-panel="verification-panel-history">Historique</button></nav><button type="button" id="sync-btn" class="top-sync-button">Synchroniser</button></header>
<main class="wrap" hidden>
<section class="panel">
<h1>Vérifier un reçu</h1>
<p class="muted">Scannez le QR du reçu pour commencer. La saisie manuelle reste disponible si nécessaire.</p>
<button type="button" id="scan-btn" class="scan-primary"><span aria-hidden="true">⌗</span> Scanner le QR</button>
<button type="button" id="manual-toggle" class="manual-toggle">Saisir le numéro du reçu</button>
<form id="form" novalidate hidden>
<label class="field">Numéro de reçu<input id="code" autocomplete="off" autocapitalize="characters" required></label>
<div class="actions"><button type="submit">Vérifier le numéro</button></div>
</form>
<video id="scan-video" class="scan-frame" playsinline hidden></video>
<div data-status></div>
<div id="result" aria-live="polite"></div>
</section>
<section class="panel"><h2>Contrôles de cette séance</h2><ul id="log" class="verify-log"></ul></section>
</main>
${core}
<script src="../shared/vendor/qrcode-generator.js?v=34"></script>
<script src="../shared/accad-core.js?v=34"></script>
<script src="../shared/accad-qr.js?v=34"></script>
<script src="../shared/accad-receipt.js?v=34"></script>
<script src="../shared/vendor/jsQR.js?v=34"></script>
<script src="../shared/accad-scanner.js?v=34"></script>
<script src="../shared/verification.js?v=41"></script>
</body>
</html>
`;
}

function manifest(name, short) {
  return JSON.stringify({
    name, short_name: short, start_url: './', scope: './', display: 'standalone', theme_color: '#0d3155', background_color: '#f4f7fb',
    icons: [
      { src: '../assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '../assets/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  }, null, 2) + '\n';
}

function write(dir, files) {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
  Object.keys(files).forEach(name => fs.writeFileSync(path.join(root, dir, name), files[name]));
}
const sw = "/* Généré par tools/build-pages.js */\nimportScripts('../shared/sw-core.js?v=41');\n";

PAYMENT.forEach(p => write(p.dir, { 'index.html': paymentPage(p), 'manifest.json': manifest('ACCAD TRACE PRO · Paiement ' + p.label, 'Paiement ' + p.label), 'sw.js': sw }));
VERIFICATION.forEach(v => write(v.dir, { 'index.html': verificationPage(v), 'manifest.json': manifest('ACCAD TRACE PRO · Vérification ' + v.label, 'Vérif. ' + v.label), 'sw.js': sw }));
write('dashboard', { 'sw.js': sw });
console.log('Pages générées :', PAYMENT.concat(VERIFICATION).map(x => x.dir).join(', '));
