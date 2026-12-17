import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

function bundledHtml() {
  const src = read('mobile/src/pwaHtml.ts');
  const m = src.match(/export const PWA_HTML = (".*");\s*$/s);
  assert.ok(m, 'PWA_HTML export found');
  return JSON.parse(m[1]);
}

test('phone app is exactly the browser PWA — no extra native sections', () => {
  const app = read('mobile/App.tsx');
  assert.ok(app.includes('screens/Pwa'), 'renders the PWA');
  for (const banned of ['Today', 'Track', 'TABS', 'notifications',
    'autoSnapshots', 'tracking'])
    assert.ok(!app.includes(banned), `App.tsx must not reference ${banned}`);
  const cfg = JSON.parse(read('mobile/app.json')).expo;
  assert.ok(!cfg.plugins, 'no native plugins');
  assert.ok(!cfg.android.permissions, 'no native permissions');
});

test('bundle is one inline script — no import map / data-URL modules', () => {
  const html = bundledHtml();
  for (const label of ['Current Trip', 'Trip Viewer', 'Trip Builder',
    'Feeling check-in', 'Connect accounts'])
    assert.ok(html.includes(label), label);
  // Dec 17 error page: relative imports inside data: URL modules do
  // not resolve in Android WebView. Ban that whole mechanism.
  assert.ok(!html.includes('importmap'));
  assert.ok(!html.includes('data:text/javascript'));
  assert.ok(!html.includes('mock-native'));
  assert.ok(!html.includes('__nativeBridge'));
  assert.ok(!html.includes('type="module"'));
  const pkg = JSON.parse(read('mobile/package.json'));
  assert.ok(pkg.dependencies['react-native-webview']);
  assert.ok(pkg.scripts['eas-build-pre-install'].includes('bundle-pwa'));
});

test('bundled scripts parse and the module registry actually runs', async () => {
  const html = bundledHtml();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]);
  assert.ok(scripts.length >= 2, 'tab-restore + shim + bundle scripts');
  for (const s of scripts) new vm.Script(s); // syntax check
  const bundle = scripts.find(s => s.includes('__mods'));
  assert.ok(bundle, 'inline module bundle present');
  // Run everything except app.js (DOM UI) and prove imports resolved:
  const cut = bundle.indexOf('__mods["app.js"]');
  assert.ok(cut > 0);
  const ctx = vm.createContext({ console });
  vm.runInContext(bundle.slice(0, cut) +
    '\n;globalThis.__out = { simulate: __mods["model.js"].simulate,' +
    ' normalizeTrip: __mods["trips.js"].normalizeTrip,' +
    ' scoreCheckin: __mods["checkins.js"].scoreCheckin,' +
    ' drawChart: __mods["chart.js"].drawChart };', ctx);
  assert.equal(typeof ctx.__out.simulate, 'function');
  assert.equal(typeof ctx.__out.normalizeTrip, 'function');
  assert.equal(typeof ctx.__out.scoreCheckin, 'function');
  assert.equal(typeof ctx.__out.drawChart, 'function');
  const rows = ctx.__out.simulate([{ sleepFt: 5000, maxFt: 6000 }]);
  assert.ok(Array.isArray(rows) && rows.length === 1);
  // Seed shim serves embedded JSON without a network.
  const shim = scripts.find(s => s.includes('trips-seed.json'));
  const sctx = vm.createContext({ console, Response, Promise });
  sctx.window = sctx;
  vm.runInContext(shim, sctx);
  const seed = await (await sctx.fetch('trips-seed.json')).json();
  assert.ok(seed && typeof seed === 'object');
});
