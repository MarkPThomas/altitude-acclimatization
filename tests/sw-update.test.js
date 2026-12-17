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
  assert.match(sw, /altitude-app-v111/);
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
