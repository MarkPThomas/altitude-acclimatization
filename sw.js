// Offline-capable service worker: network-first app shell so a refresh
// always picks up new code when online (cache-first stranded Mark on a
// stale shell Dec 17 — tooltip fixes live but invisible until a second
// reload); cache fallback keeps full offline use. Fetches bypass the
// HTTP cache too (GitHub Pages max-age stranded Mark on the pre-v109
// Log entry heading Dec 17: SW updated, page shell did not).
const CACHE = 'altitude-app-v112';
const SHELL = ['./','index.html','app.js','model.js','store.js','chart.js','trips.js',
  'importers.js','sync.js','units.js','altimeter.js','checkins.js','connect.js','backend-sync.js','styles.css','manifest.webmanifest','icon.svg','icon-maskable.svg',
  'seed-actuals.js','day-edit.js','seed-garmin.js','seed-spo2.js','seed-data.json','trips-seed.json'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })
      .then(hit => hit || caches.match('index.html'))));
});
