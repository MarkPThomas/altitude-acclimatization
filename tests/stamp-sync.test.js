import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { suggestedStampKind, applyStamp } from '../stamp.js';
import { seedActualsToApply, SEED_ACTUAL_DAYS } from '../seed-actuals.js';
import { readLastSync, recordLastSync, lastSyncLine } from '../backend-sync.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('stamp kind pre-selects by time of day only', () => {
  const at = h => suggestedStampKind(new Date(2026, 11, 30, h, 0));
  assert.equal(at(3), 'sleep');
  assert.equal(at(4), 'max');
  assert.equal(at(9), 'max');
  assert.equal(at(14), 'max');
  assert.equal(at(15), 'sleep');
  assert.equal(at(21), 'sleep');
});

test('stamp declares sleeping vs max, manual, other field untouched', () => {
  const planned = { campLabel: 'Cotopaxi Refuge', highpointLabel: 'Cotopaxi',
    sleepFt: 15958, maxFt: 19347 };
  const sleep = applyStamp({ planned, tripId: 't1', date: '2026-12-31',
    kind: 'sleep', altitudeFt: 15900, id: 's1' });
  assert.deepEqual([sleep.sleepFt, sleep.maxFt, sleep.source, sleep.kind],
    [15900, null, 'manual-stamp', 'actual']); // planned max not promoted
  const max = applyStamp({ existing: sleep, tripId: 't1', date: '2026-12-31',
    kind: 'max', altitudeFt: 19347, id: 's2' });
  assert.deepEqual([max.sleepFt, max.maxFt], [15900, 19347]);
  // A lower max stamp never lowers a higher recorded max.
  const lower = applyStamp({ existing: max, tripId: 't1', date: '2026-12-31',
    kind: 'max', altitudeFt: 18000, id: 's3' });
  assert.equal(lower.maxFt, 19347);
  assert.throws(() => applyStamp({ tripId: 't1', date: '2026-12-31',
    kind: 'sleep', altitudeFt: null, id: 's4' }), /Enter an altitude/);
  assert.throws(() => applyStamp({ tripId: 't1', date: '2026-12-31',
    kind: '', altitudeFt: 10000, id: 's5' }), /Choose Sleeping or High point/);
});

test('manual stamp of a seed row is never overwritten by seed', () => {
  const seed = SEED_ACTUAL_DAYS.find(d => d.date === '2026-12-30');
  const stamped = applyStamp({ existing: seed, tripId: seed.tripId,
    date: seed.date, kind: 'sleep', altitudeFt: 7300, id: 'x' });
  assert.ok(!seedActualsToApply([stamped]).some(d => d.date === '2026-12-30'));
});

test('stamp + sync buttons wired, honest sync, no keys', () => {
  assert.match(html, /id="stamp-altitude"[^>]*>Stamp altitude</);
  assert.match(html, /class="secondary sync-now"[^>]*>Sync Strava \+ Garmin</);
  assert.match(html, /id="sync-now-settings"[^>]*>Sync now</);
  // Two taps: Stamp altitude, then one large classification button saves.
  assert.match(html, /data-stamp-kind="sleep"[^>]*>Sleeping</);
  assert.match(html, /data-stamp-kind="max"[^>]*>High point</);
  assert.doesNotMatch(html, /id="stamp-save"/);
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.stamp-choice\{min-height:72px/);
  assert.match(html, /id="stamp-altitude-input"/); // manual fallback entry
  assert.match(app, /suggestedStampKind\(\)/);
  assert.match(app, /applyStamp\(/);
  assert.match(app, /readGpsAltitude\(\)/);
  assert.match(app, /detectBarometer\(\)\.available/);
  // Sync probes the configured backend; unconfigured says so plainly.
  assert.match(app, /async function syncNow/);
  assert.match(app, /backendUnavailableNotice\(\)/);
  assert.match(app, /probeBackend\(\)/);
  // Connectivity first, no polling; auto only on load/online + backend.
  assert.match(app, /navigator\.onLine === false/);
  assert.match(app, /addEventListener\('online'/);
  assert.doesNotMatch(app, /setInterval\([^)]*syncNow/);
  assert.match(html, /id="last-updated-status"/);
  assert.match(app, /renderLastSync\(\)/);
  assert.doesNotMatch(app + html, /client_secret|api[_-]?key\s*[:=]\s*['"][^'"]+['"]/i);
  assert.match(sw, /altitude-app-v131/);
  assert.match(sw, /'stamp\.js'/);
});

test('last-sync persists per source, never faked', () => {
  const store = { v: null, getItem() { return this.v; },
    setItem(k, v) { this.v = v; } };
  assert.deepEqual(readLastSync(store), {});
  assert.equal(lastSyncLine('strava', {}, true),
    "Strava last updated: never — account sync isn't available yet");
  recordLastSync('garmin', new Date('2027-01-08T10:30:00Z'), store);
  assert.equal(lastSyncLine('garmin', readLastSync(store)),
    'Garmin last updated 2027-01-08 10:30');
  assert.match(lastSyncLine('strava', readLastSync(store), true), /never/);
});
