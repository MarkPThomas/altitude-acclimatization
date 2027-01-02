import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { altitudeAxisRange, spo2AxisRange, spo2Series, spo2MarkerFor,
  LAYERS, LAYER_SWATCHES, dayDivides, combinedBloodSeries, bloodPointDetail } from '../chart.js';

test('altitude axis min always 0 unless negative data', () => {
  assert.equal(altitudeAxisRange([5280, 10152, 22841]).min, 0);
  assert.equal(altitudeAxisRange([]).min, 0);
  assert.equal(altitudeAxisRange([50]).min, 0);
  const neg = altitudeAxisRange([-200, 5000]);
  assert.ok(neg.min < -200 && neg.min % 1000 === 0);
  assert.ok(altitudeAxisRange([22841]).max > 22841);
});

test('SpO2 axis 70-100, extends below 70 to data-5 rounded down to 5', () => {
  assert.deepEqual(spo2AxisRange([81, 97]),
    { min: 70, max: 100, ticks: [70, 80, 90, 100], label: 'SpO2 % (70–100)' });
  assert.equal(spo2AxisRange([]).min, 70);
  assert.equal(spo2AxisRange([68]).min, 60);
  assert.equal(spo2AxisRange([64]).min, 55);
  assert.deepEqual(spo2AxisRange([64]).ticks, [55, 60, 70, 80, 90, 100]);
});

test('legend swatches: every layer, color/thickness/pattern/marker', () => {
  for (const l of LAYERS) {
    const sw = LAYER_SWATCHES[l.key];
    assert.ok(sw?.color && sw.width > 0 && Array.isArray(sw.dash), l.key);
  }
  assert.equal(LAYER_SWATCHES.sa.width, 3.5);
  assert.ok(LAYER_SWATCHES.aa.width < LAYER_SWATCHES.sa.width);
  assert.ok(LAYER_SWATCHES.aa.alpha < 1);
  assert.deepEqual(LAYER_SWATCHES.planned.dash, [6, 4]);
  assert.deepEqual(LAYER_SWATCHES.highpoint.dash, [0.1, 5]);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // Line swatches only where a line key helps (SA/CA/AA); SpO2 has
  // no white orb / redundant description (Mark Dec 17) — its colored
  // morning/midday/evening category samples below are the key;
  // sleep/highpoint/planned/watch show node samples instead (Mark Dec 17:
  // no generic grayscale line key when unique nodes are shown). Feeling
  // has mode radios + per-category swatches, no Feeling checkbox/swatch.
  for (const k of ['sa', 'ca', 'aa', 'sleep', 'highpoint'])
    assert.ok(html.includes(`data-swatch="${k}"`), `swatch in legend: ${k}`);
  for (const k of ['planned', 'watch', 'spo2Morning', 'spo2Midday', 'spo2Evening'])
    assert.ok(!html.includes(`data-swatch="${k}"`), `no line key: ${k}`);
  assert.ok(html.includes('id="spo2-chart"'));
  assert.ok(html.includes('Resting-HR strain')); assert.ok(!html.includes('watch-chart'));
});

test('day line x === tick x for every day', () => {
  const ds = dayDivides(['2026-12-11', '2026-12-12', '2026-12-13'],
    { plotWidth: 600, today: '2026-12-12' });
  const x = i => 52 + 500 * i / 2;
  for (const d of ds) assert.equal(x(d.lineIndex), x(d.tickIndex));
});

test('SpO2 panel series: context markers, PI suspect hollow flag, offsets', () => {
  const dates = ['2026-12-12', '2026-12-13', '2026-12-14'];
  const { points, range } = spo2Series([
    { timestamp: '2026-12-13T07:24:00', spo2: 81, pi: 7.4, contextCategory: 'morning' },
    { timestamp: '2026-12-13T17:23:00', spo2: 86, pi: 3.2, contextCategory: 'post-hike' },
    { timestamp: '2026-12-14T01:44:00', spo2: 85, pi: 2.1, contextCategory: 'evening' },
    { timestamp: '2026-12-20T12:00:00', spo2: 90, pi: 5 },
  ], dates);
  assert.equal(points.length, 3); // out-of-range excluded
  assert.deepEqual(points.map(p => p.shape), ['circle', 'circle', 'cross']); // post-hike=midday orb, PI<3 red X
  assert.deepEqual(points.map(p => p.series), ['morning', 'midday', 'evening']);
  assert.equal(points[2].suspect, true); // PI 2.1 < 3 -> hollow
  assert.equal(points[0].suspect, false);
  assert.ok(points[0].xIndex < 1 && points[1].xIndex > 1);
  assert.equal(range.min, 70);
  assert.equal(spo2MarkerFor({ context: 'midday rest' }).shape, 'diamond');
  assert.equal(spo2MarkerFor({}).shape, 'cross');
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  assert.ok(chart.includes('export function drawSpo2Chart'));
  assert.ok(!chart.includes('ySpo2')); // no SpO2 on altitude axis
});

test('combined panel: seeded Dec9-Jan2 map to Dec11-start dates/values', () => {
  const seed = JSON.parse(readFileSync(new URL('../seed-data.json', import.meta.url), 'utf8'));
  const dates = [];
  for (let d = new Date(2026, 11, 11); d <= new Date(2027, 0, 24); d.setDate(d.getDate() + 1))
    dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  const c = combinedBloodSeries(seed,
    [{ date: '2026-12-15', context: 'morning', overnightHrvMs: 42, overnightRestingHrBpm: 68 }],
    dates);
  // Dec 9-10 home readings are pre-trip (display starts Dec 11): excluded.
  assert.equal(c.spo2Points.length, 45);
  assert.deepEqual(c.spo2Points.map(p => [p.date, p.spo2, p.hr]),
    [['2026-12-12', 95, 70], ['2026-12-12', 90, 80],
     ['2026-12-13', 93, 63], ['2026-12-13', 86, 84],
     ['2026-12-13', 85, 77], ['2026-12-14', 85, 71],
     ['2026-12-14', 81, 69], ['2026-12-14', 90, 72],
     ['2026-12-14', 91, 77], ['2026-12-15', 90, 66],
     ['2026-12-15', 92, 83], ['2026-12-16', 93, 101],
     ['2026-12-17', 96, 80], ['2026-12-18', 93, 94],
     ['2026-12-18', 96, 80], ['2026-12-19', 94, 75],
     ['2026-12-19', 94, 63], ['2026-12-20', 92, 64],
     ['2026-12-20', 88, 90], ['2026-12-20', 90, 73],
     ['2026-12-21', 95, 65], ['2026-12-21', 95, 82],
     ['2026-12-22', 97, 82], ['2026-12-22', 96, 65],
     ['2026-12-22', 92, 69], ['2026-12-23', 95, 60],
     ['2026-12-23', 70, 77], ['2026-12-23', 84, 75],
     ['2026-12-24', 90, 80], ['2026-12-24', 96, 65],
     ['2026-12-25', 97, 62], ['2026-12-25', 93, 67],
     ['2026-12-25', 90, 63], ['2026-12-26', 66, 84],
     ['2026-12-26', 92, 84], ['2026-12-27', 95, 75],
     ['2026-12-27', 94, 74], ['2026-12-28', 95, 73], ['2026-12-28', 87, 68],
     ['2026-12-28', 87, 75], ['2026-12-30', 94, 62],
     ['2026-12-31', 96, 70], ['2026-12-31', 85, 80],
     ['2027-01-01', 85, 85], ['2027-01-02', 98, 65]]);
  // xIndex: Dec12=day1, Dec13=day2, Dec14=day3 (+ time-of-day offset)
  assert.equal(c.spo2Points[0].xIndex, 1); // noon
  assert.ok(c.spo2Points[2].xIndex > 1.7 && c.spo2Points[2].xIndex < 2);
  assert.ok(Math.abs(c.spo2Points[8].xIndex - 3.07) < 0.01);
  // PI encoding: only Dec14 11:51 PI2.1 suspect/cross, rest good/filled
  assert.deepEqual(c.spo2Points.filter(p => p.suspect).map(p => p.pi), [2.1, 2.2, 2.8, 2.1, 1.2]);
  assert.equal(c.spo2Points.find(p => p.suspect).shape, 'cross');
  assert.ok(c.spo2Points.filter(p => !p.suspect).every(p => p.piQuality === 'good'));
  assert.deepEqual([c.range.min, c.range.max], [60, 100]);
  assert.ok(c.hrRange.min <= 63 && c.hrRange.max >= 84);
  assert.ok(c.hrvRange.min <= 42 && c.hrvRange.max >= 42);
  assert.match(bloodPointDetail({ ...c.spo2Points[8], kind: 'pulse-hr' }).lines[0],
    /Pulse HR 77 bpm · SpO2 91% · PI 5\.2%/);
  assert.match(bloodPointDetail({ ...c.watchPoints[0], kind: 'hrv' }).lines[0],
    /HRV 42 ms/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal((html.match(/<h2>Current Trip<\/h2>/g) || []).length, 1);
  assert.ok(!html.includes('recorded panels'));
  assert.ok(!html.includes('watch-subplot'));
});
