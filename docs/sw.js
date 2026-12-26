// Страница открывается сразу из копии на телефоне, свежая скачивается следом. Данные полки здесь не хранятся.
const C = 'polka-15', PICS = 'polka-pics', FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'account.js'];
const OPEN = /^(upload|thumb)\.wikimedia\.org$|^static\.tvmaze\.com$/;     // отсюда обложки можно хранить и видеть без интернета
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('polka-') && k !== C && k !== PICS).map(k => caches.delete(k)))).then(() => clients.claim())));
async function own(e) {
  const c = await caches.open(C), key = e.request.mode === 'navigate' ? './' : e.request, had = await c.match(key, { ignoreSearch: true });
  const net = fetch(e.request.mode === 'navigate' ? './' : e.request, { cache: 'no-cache' }).then(async r => {
    if (!r.ok) return r;
    const old = had && had.headers.get('etag'), now = r.headers.get('etag');
    await c.put(key, r.clone());
    if (old && now && old !== now) for (const w of await clients.matchAll()) w.postMessage('new');
    return r;
  });
  if (had) { e.waitUntil(net.catch(() => {})); return had; }
  return net;
}
async function pic(e) {
  const c = await caches.open(PICS), had = await c.match(e.request.url);
  if (had) return had;
  try {
    const r = await fetch(e.request.url, { mode: 'cors', credentials: 'omit' });
    if (r.ok) e.waitUntil(c.put(e.request.url, r.clone()).then(() => c.keys()).then(k => Promise.all(k.slice(0, Math.max(0, k.length - 250)).map(x => c.delete(x)))).catch(() => {}));
    return r;
  } catch { return fetch(e.request); }
}
addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin) e.respondWith(own(e));
  else if (e.request.destination === 'image' && OPEN.test(u.host)) e.respondWith(pic(e));
});
