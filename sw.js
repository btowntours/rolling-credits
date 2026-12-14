/* Rolling Credits service worker: lets the site install as a phone app and open without a connection.
   Network first for the site's own files, always checking with the server (no-cache), so updates show on the next refresh, the saved copy only when offline. */
const CACHE = 'rc-site-v111';
const FILES = ['./', 'index.html', 'css/phone.css', 'css/b.css', 'js/rcdata.js', 'js/rcserver.js', 'js/import.js', 'js/setup.js', 'js/boot.js', 'js/splash.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rc-site-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // Google, TMDB and Wikidata go straight to the network
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
