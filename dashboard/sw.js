const CACHE='accad-trace-pro-dashboard-v1';
const ASSETS=['./','./index.html','./app.js','../shared/config.js','../shared/api.js','../shared/app.js','../shared/styles.css','../assets/logo.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>event.respondWith(caches.match(event.request).then(response=>response||fetch(event.request))));
