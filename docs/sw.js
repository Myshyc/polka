// Сеть первой, копия на случай без интернета. Данные полки здесь не хранятся.
const C = 'polka-14', FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'account.js'];
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !new URL(e.request.url).search) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
