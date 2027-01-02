import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LAYERS, normalizeLayers, layersFromOpts } from '../chart.js';
import { mergePlannedActual, normalizeDay, warpedTripModel } from '../trips.js';

test('shared layers: same set/defaults, normalize + legacy flags', () => {
  assert.deepEqual(LAYERS.map(l => l.key),
    ['sa', 'ca', 'sleep', 'highpoint', 'planned', 'aa', 'spo2Morning', 'spo2Midday', 'spo2Evening', 'symptoms', 'watch']);
  const d = normalizeLayers(null);
  assert.ok(d.sa && d.ca && d.sleep && d.highpoint && d.planned && d.spo2Morning && d.spo2Midday && d.spo2Evening && d.aa);
  assert.equal(normalizeLayers({ sa: false, bogus: true }).sa, false);
  assert.equal(normalizeLayers({ sa: 'yes' }).sa, true); // non-bool ignored
  assert.equal(layersFromOpts({ layers: d, showAA: true }).aa, true);
});
test('per-panel accordion toggles in HTML drive both charts; trip remembered', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal((html.match(/data-layer=/g) || []).length, 15); // Current 10 (SpO2 morning/midday/evening split Jan 2) + Viewer grouped key 5 (sleep/highpoint + SA/CA/AA)
  assert.match(html, /id="model-trip-select"/);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /altitude-layers/); assert.match(app, /altitude-trip-id/);
  assert.match(app, /graph-prefs/); assert.doesNotMatch(app, /tripOverlay/); assert.doesNotMatch(html, /id="chart"/);
  assert.match(app, /warpedTripModel\(merged, localDateStr\(\)/);
});
test('warped model: actuals replace plan past, warp future SA/CA', () => {
  const planned = [['2026-12-12', 5000, 5000], ['2026-12-13', 5000, 5000],
    ['2026-12-14', 5000, 5000], ['2026-12-20', 9350, 9350]]
    .map(([date, sleepFt, maxFt], i) => normalizeDay(
      { id: `p${i}`, date, sleepFt, maxFt, kind: 'planned' }));
  // Actual Leadville nights far above plan; Dec 14 actual max only (Garmin).
  const actual = [normalizeDay({ id: 'a1', date: '2026-12-12', sleepFt: 10152, maxFt: 11318, kind: 'actual' }),
    normalizeDay({ id: 'a2', date: '2026-12-13', sleepFt: 10152, maxFt: 10400, kind: 'actual' }),
    normalizeDay({ id: 'a3', date: '2026-12-14', sleepFt: null, maxFt: 12200, kind: 'actual', source: 'garmin' })];
  const merged = mergePlannedActual(planned, actual);
  const { inputs, warpedModel, plannedModel } = warpedTripModel(merged, '2026-12-15');
  assert.equal(inputs[0].sleepFt, 10152);          // actual replaced plan
  assert.equal(inputs[2].sleepFt, 5000);           // fieldwise: planned sleep kept
  assert.equal(inputs[2].maxFt, 12200);            // actual max used
  assert.equal(inputs[3].sleepFt, 9350);           // future stays planned
  const w = warpedModel.at(-1), p = plannedModel.at(-1);
  assert.ok(w.saFt > p.saFt + 500, `warped SA ${w.saFt} vs planned ${p.saFt}`);
  assert.equal(w.caFt - w.saFt, 4000);
  assert.ok(plannedModel[0].saFt < warpedModel[0].saFt); // original faint differs
});
