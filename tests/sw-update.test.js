import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../chart.js';

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

// Dec 17: altitude tooltip fixes were live (v51+) but invisible on Mark's
// screen — cache-first SW served the stale shell on refresh while the new
// SW installed in the background; running page stayed old until 2nd reload.
test('SW is network-first with cache fallback (no stale shell)', () => {
  assert.match(sw, /altitude-app-v117/);
  const fetchBody = sw.slice(sw.indexOf("addEventListener('fetch'"));
  assert.ok(fetchBody.indexOf('fetch(e.request') <
    fetchBody.indexOf('caches.match'), 'network before cache');
  assert.match(fetchBody, /\.catch\(\(\) => caches\.match/);
  // Bypass HTTP cache too: Pages max-age stranded the pre-v109 shell
  // (Log entry heading, no fold) under an updated SW on Mark's screen.
  assert.match(fetchBody, /cache: 'no-cache'/);
  assert.match(sw, /new Request\(u, \{ cache: 'reload' \}\)/);
});

test('app reloads once when a new SW takes control + checks update', () => {
  assert.match(app, /controllerchange/);
  assert.match(app, /reg\.update\(\)/);
  assert.match(app, /updateViaCache: 'none'/);
  // Rapid pushes (v112-v115 in minutes, Dec 17): the 30s reload guard
  // must DEFER the reload, never drop it — dropping stranded Mark on
  // pre-v115 code where click-drag still did nothing.
  assert.match(app, /swReloadTimer = setTimeout\(reloadForNewSw, wait \+ 250\)/);
  assert.ok(!/Date\.now\(\) - last < 30000\) return/.test(app),
    'guard must not return-and-drop the reload');
});

test('altitude tooltip: separate SA/CA/AA lines, swatches, altitude then source', () => {
  const day = { date: '2026-12-13', label: 'Leadville',
    actualSleepFt: 10152, plannedSleepFt: 10152,
    actualMaxFt: 10400, plannedMaxFt: 10400,
    instanceSleepFt: 10152, instanceMaxFt: 10400 };
  const d = C.buildDayDetail(day, { saFt: 12000, caFt: 16000, aaFt: 9000,
    today: '2026-12-17', entries: [], checkins: [] });
  const p = C.panelTooltip('altitude', day,
    { altitudeDetail: d, dates: ['2026-12-13'] });
  assert.deepEqual(p.lines.slice(0, 5), [
    '● Sleep: 10,152 ft recorded — Leadville',
    '▲ Highpoint: 10,400 ft recorded',
    '— SA can sleep at 12,000 ft',
    '— CA can climb to 16,000 ft',
    '— AA 9,000 ft']);
  assert.deepEqual(p.swatches.map(s => s.shape),
    ['circle', 'triangle', 'line', 'line', 'line']);
  assert.equal(p.swatches[0].pattern, 'filled');
  assert.equal(p.swatches[1].color, '#e80');
});

// Dec 17 console: "Failed to execute 'put' on 'Cache': Request scheme
// 'chrome-extension' is unsupported" — the SW intercepted extension
// requests and tried to cache them. It must pass non-http(s) and
// cross-origin requests through untouched, cache only good
// same-origin responses, and swallow cache-write failures.
test('SW ignores non-http and cross-origin, cache put cannot reject', async () => {
  const { runInNewContext } = await import('node:vm');
  const handlers = {};
  let putCalls = 0;
  const sandbox = {
    URL, Promise, console,
    location: { origin: 'https://markpthomas.github.io' },
    addEventListener: (name, fn) => { handlers[name] = fn; },
    skipWaiting() {}, clients: { claim() {} },
    caches: {
      open: async () => ({ addAll: async () => {},
        put: async () => { putCalls++;
          throw new TypeError("Request scheme 'chrome-extension' is unsupported"); } }),
      keys: async () => [], delete: async () => true,
      match: async () => undefined,
    },
    fetch: async () => ({ ok: true, type: 'basic', clone() { return this; } }),
  };
  sandbox.self = sandbox;
  runInNewContext(sw, sandbox);
  const fire = url => {
    let responded = null;
    handlers.fetch({ request: { method: 'GET', url },
      respondWith: p => { responded = p; } });
    return responded;
  };
  // Extension + cross-origin: not intercepted at all.
  assert.equal(fire('chrome-extension://abc/frame.js'), null);
  assert.equal(fire('https://example.com/x.js'), null);
  // Same-origin: served, and the rejecting cache put is swallowed
  // (no uncaught rejection, response still resolves).
  const res = await fire('https://markpthomas.github.io/altitude-acclimatization/app.js');
  assert.equal(res.ok, true);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(putCalls, 1);
});
