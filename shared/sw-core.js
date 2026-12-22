/*
 * Service worker commun. Chaque espace l'importe via son propre sw.js (importScripts), ce qui
 * remplace proprement les anciens service workers déjà installés sur les téléphones.
 * Stratégie : réseau d'abord (le code à jour passe dès qu'il y a du réseau), cache en secours hors ligne.
 * Les appels à l'API Google ne sont JAMAIS interceptés.
 */
// Incrémenté pour forcer les PWA déjà installées à récupérer api.js/config.js
// à jour après une nouvelle publication GitHub Pages.
const VERSION = '36';
const CACHE = 'accad-trace-pro-v' + VERSION;
const SHARED = ['config.js', 'api.js', 'ui.js', 'session.js', 'payment.js', 'deposit.js', 'internal-check.js', 'verification.js',
  'accad-core.js', 'accad-qr.js', 'accad-receipt.js', 'accad-scanner.js', 'offline-store.js', 'vendor/qrcode-generator.js', 'vendor/jsQR.js',
  'styles.css', 'app.css', 'redesign.css'];
const ASSETS = ['logo.png', 'receipt-logo-58mm-compact.png', 'favicon.png', 'icon-192.png'];

self.addEventListener('install', event => {
  const scope = self.registration.scope;
  const urls = ['./', './index.html']
    .concat(SHARED.map(f => '../shared/' + f + (f.endsWith('.js') ? '?v=' + VERSION : '')), ASSETS.map(f => '../assets/' + f))
    .map(u => new URL(u, scope).href);
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(urls.map(u => cache.add(new Request(u, {cache: 'reload'})).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('accad-trace-pro-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(fetch(request, {cache: 'no-cache'}).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(request, copy)); }
    return response;
  }).catch(() => caches.match(request).then(hit => hit || caches.match(new URL('./index.html', self.registration.scope).href))));
});
