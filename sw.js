// Offline-capable service worker: network-first app shell so a refresh
// always picks up new code when online (cache-first stranded Mark on a
// stale shell Dec 17 — tooltip fixes live but invisible until a second
// reload); cache fallback keeps full offline use. Fetches bypass the
// HTTP cache too (GitHub Pages max-age stranded Mark on the pre-v109
// Log entry heading Dec 17: SW updated, page shell did not).
const CACHE = 'altitude-app-v129';
const SHELL = ['./','index.html','app.js','model.js','store.js','chart.js','trips.js',
  'importers.js','sync.js','units.js','altimeter.js','checkins.js','connect.js','backend-sync.js','styles.css','manifest.webmanifest','icon.svg','icon-maskable.svg',
  'seed-actuals.js','stamp.js','day-edit.js','seed-garmin.js','seed-spo2.js','seed-data.json','trips-seed.json'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Only handle our own http(s) shell. Extension requests
  // (chrome-extension://, Dec 17 console errors) and cross-origin
  // fetches must pass through untouched: Cache.put rejects
  // non-http schemes, and intercepting them only breaks the caller.
  let url;
  try { url = new URL(e.request.url); } catch { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
      // Cache only good same-origin responses, and never let a
      // cache-write failure surface as an uncaught rejection.
      if (r.ok && (r.type === 'basic' || r.type === 'default')) {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      }
      return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })
      .then(hit => hit || caches.match('index.html'))));
});
