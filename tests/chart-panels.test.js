import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { altitudeAxisRange, spo2AxisRange, spo2Series, spo2MarkerFor,
  LAYERS, LAYER_SWATCHES, dayDivides } from '../chart.js';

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
  assert.deepEqual(LAYER_SWATCHES.highpoint.dash, [2, 3]);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const l of LAYERS)
    assert.ok(html.includes(`data-swatch="${l.key}"`), `swatch in legend: ${l.key}`);
  assert.ok(html.includes('id="spo2-chart"'));
  assert.ok(!html.includes('right axis'));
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
  assert.deepEqual(points.map(p => p.shape), ['circle', 'triangle', 'square']);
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
