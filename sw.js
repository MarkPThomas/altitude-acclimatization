// Offline-first service worker: cache-first app shell, no network dependency.
const CACHE = 'altitude-app-v47';
const SHELL = ['./','index.html','app.js','model.js','store.js','chart.js','trips.js',
  'importers.js','sync.js','units.js','altimeter.js','checkins.js','connect.js','styles.css','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png','favicon-32.png',
  'seed-actuals.js','day-edit.js','seed-garmin.js','seed-data.json','trips-seed.json'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit =>
    hit || fetch(e.request).then(r => { const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match('index.html'))));
});
