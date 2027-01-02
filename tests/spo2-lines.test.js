import test from 'node:test'; import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { spo2Series, spo2Lines, spo2SeriesKey } from '../chart.js';
const seed = JSON.parse(readFileSync(new URL('../seed-data.json', import.meta.url)));
const dates = Array.from({ length: 6 }, (_, i) => `2026-12-${11 + i}`);

test('SpO2 split morning/midday/evening, each chronological, never backtracks', () => {
  const { points, lines } = spo2Series(seed, dates);
  assert.deepEqual(lines.map(l => l.key), ['morning', 'midday', 'evening']);
  const vals = Object.fromEntries(lines.map(l => [l.key, l.points.map(p => p.spo2)]));
  assert.deepEqual(vals.morning, [93, 81, 93]);          // Dec13, 14, 16
  assert.deepEqual(vals.midday, [95, 86, 90, 91, 90]);   // Dec12 noon, 13 post-hike, 14 x2, 15
  assert.deepEqual(vals.evening, [90, 85, 85, 92]);      // Dec12, 13 nap, 14 01:44, 15
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++)
      assert.ok(line.points[i].xIndex > line.points[i - 1].xIndex,
        `${line.key} backtracks at ${line.points[i].date}`);
    for (const run of line.runs)
      for (let i = 1; i < run.length; i++)
        assert.ok(run[i].xIndex > run[i - 1].xIndex);
  }
  // All points accounted for, sorted overall by time-of-day x.
  assert.equal(lines.reduce((n, l) => n + l.points.length, 0), points.length);
  assert.deepEqual(lines.map(l => l.shape), ['circle', 'circle', 'circle']);
  assert.equal(new Set(lines.map(l => l.color)).size, 3);
});

test('series classification: context wins, hour buckets awake/other', () => {
  assert.equal(spo2SeriesKey({ contextCategory: 'sleep' }, 1.7), 'evening');
  assert.equal(spo2SeriesKey({ contextCategory: 'post-exertion' }), 'midday');
  assert.equal(spo2SeriesKey({ contextCategory: 'awake' }, 11.85), 'midday');
  assert.equal(spo2SeriesKey({}, 7), 'morning');
  assert.equal(spo2SeriesKey({}, 20), 'evening');
  assert.equal(spo2SeriesKey({}, 2), 'evening');
  // Unsorted input still yields chronological lines.
  const shuffled = [...seed].reverse();
  for (const line of spo2Lines(spo2Series(shuffled, dates).points))
    for (let i = 1; i < line.points.length; i++)
      assert.ok(line.points[i].xIndex > line.points[i - 1].xIndex);
});

test('drawSpo2Chart draws per-series lines, legend swatches match', () => {
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  const fn = chart.slice(chart.indexOf('export function drawSpo2Chart'));
  assert.match(fn, /for \(const line of spo2Lines\(visiblePoints\)\)/);
  assert.match(fn, /ctx\.strokeStyle = line\.color/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const c of ['#34d399', '#38bdf8', '#a78bfa']) assert.ok(html.includes(c), c);
  assert.match(html, /morning/);
});

test('HRV diamonds drawn from seeded Garmin check-ins (regression Dec17)', async () => {
  const { drawSpo2Chart } = await import('../chart.js');
  const { SEED_GARMIN_CHECKINS } = await import('../seed-garmin.js');
  const ctx = new Proxy({}, { get: (t, k) => k === 'measureText'
    ? () => ({ width: 20 }) : (t[k] ?? (() => {})), set: () => true });
  const canvas = { clientWidth: 900, clientHeight: 260, getContext: () => ctx };
  const merged = Array.from({ length: 45 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 11 + i));
    return { date: d.toISOString().slice(0, 10) }; });
  drawSpo2Chart(canvas, merged, seed,
    { checkins: SEED_GARMIN_CHECKINS, showSpo2: true, showWatch: true, today: '2026-12-17' });
  const hrv = canvas._spo2Points.filter(p => p.kind === 'hrv');
  assert.deepEqual(hrv.map(p => p.overnightHrvMs), [45, 52, 39, 31, 34, 42, 41, 36, 49, 38, 33, 48, 35, 49, 40, 48, 48, 62, 24, 51]);
});

test('SpO2 time-of-day layers toggle separately (Mark, Jan 2)', async () => {
  const { normalizeLayers, layersFromOpts, visibleSpo2Points,
    spo2LayerAnyOn, panelTooltip, drawSpo2Chart } = await import('../chart.js');
  // Defaults all on; legacy single spo2 pref migrates to all three.
  const d = normalizeLayers(null);
  assert.ok(d.spo2Morning && d.spo2Midday && d.spo2Evening);
  const legacyOff = normalizeLayers({ spo2: false });
  assert.ok(!legacyOff.spo2Morning && !legacyOff.spo2Midday && !legacyOff.spo2Evening);
  // Per-series pref beats legacy; legacy showSpo2 flag sets all three.
  assert.equal(normalizeLayers({ spo2: false, spo2Morning: true }).spo2Morning, true);
  assert.ok(!spo2LayerAnyOn(layersFromOpts({ showSpo2: false })));
  const { points } = spo2Series(seed, dates);
  const morningOnly = visibleSpo2Points(points,
    { ...d, spo2Midday: false, spo2Evening: false });
  assert.ok(morningOnly.length > 0);
  assert.ok(morningOnly.every(p => p.series === 'morning'));
  assert.equal(visibleSpo2Points(points, d).length, points.length);
  // Legend carries one checkbox per series, no single spo2 toggle.
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const k of ['spo2Morning', 'spo2Midday', 'spo2Evening'])
    assert.ok(html.includes(`data-layer="${k}"`), k);
  assert.ok(!html.includes('data-layer="spo2"'));
  // Unreliable-PI key is its own line at the top of the SpO2 legend
  // (Mark, Jan 2), not tacked onto the evening row.
  const legend = html.slice(html.indexOf('data-panel-legend="spo2-hrv"'));
  const keyAt = legend.indexOf('PI &lt; 3% — SpO2 unreliable');
  assert.ok(keyAt > -1 && keyAt < legend.indexOf('data-layer="spo2Morning"'));
  const eveningRow = legend.slice(legend.indexOf('data-layer="spo2Evening"'),
    legend.indexOf('data-layer="watch"'));
  assert.ok(!eveningRow.includes('PI &lt; 3%'));
  // Drawn geometry + tooltip honor the toggles; HRV untouched.
  const ctx = new Proxy({}, { get: (t, k) => k === 'measureText'
    ? () => ({ width: 20 }) : (t[k] ?? (() => {})), set: () => true });
  const canvas = { clientWidth: 900, clientHeight: 260, getContext: () => ctx };
  const merged = dates.map(date => ({ date }));
  drawSpo2Chart(canvas, merged, seed,
    { layers: { ...d, spo2Midday: false, spo2Evening: false },
      showWatch: true, today: '2026-12-14' });
  const drawn = canvas._spo2Points.filter(p => p.kind === 'spo2');
  assert.ok(drawn.length > 0 && drawn.every(p => p.series === 'morning'));
  const tip = panelTooltip('spo2-hrv', { date: '2026-12-14' },
    { entries: seed, checkins: [], dates,
      layers: { ...d, spo2Midday: false, spo2Evening: false } });
  assert.ok(tip.lines.some(l => /morning/.test(l)));
  assert.ok(!tip.lines.some(l => /midday|evening/.test(l)));
});
