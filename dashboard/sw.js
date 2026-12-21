const CACHE='accad-trace-pro-dashboard-v10';
const ASSETS=['./','./index.html','./app.js','../shared/config.js','../shared/api.js','../shared/app.js','../shared/styles.css','../assets/logo.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const path=new URL(event.request.url).pathname;
  if(path.endsWith('.js')){
    event.respondWith(fetch(event.request).catch(()=>caches.match(event.request)));
    return;
  }
  event.respondWith(caches.match(event.request).then(response=>response||fetch(event.request)));
});
