// Keeps the last page and list that loaded, for venues with no signal. The network always goes first.
const CACHE = 'radar-4';
const SHELL = ['./', 'styles.css', 'art.js', 'app.js', 'scene.js', 'clipper.js', 'icon.svg', 'manifest.json', 'events.json', 'fonts/archivo-latin.woff2', 'fonts/readex-latin.woff2', 'fonts/readex-arabic.woff2'];

addEventListener('install', (ev) => { ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => skipWaiting())); });
addEventListener('activate', (ev) => { ev.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim())); });
addEventListener('fetch', (ev) => {
  const url = new URL(ev.request.url);
  if (ev.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // Only the page itself stands in for the page: opening events.csv in a tab must not replace it.
  const page = ev.request.mode === 'navigate' && url.pathname === new URL(registration.scope).pathname;
  const key = page ? './' : url.pathname;
  ev.respondWith(fetch(ev.request).then((res) => {
    if (res.ok) { const copy = res.clone(); ev.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))); }
    return res;
  }).catch(() => caches.match(key).then((hit) => hit || Response.error())));
});
