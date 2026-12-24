import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clampDateRange, panDateRange } from '../chart.js';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('clip then slide: pan preserves zoom width, clamps at both ends', () => {
  const zoom = clampDateRange({ start: 10, end: 16 }, 45); // 7-day window
  assert.deepEqual(panDateRange(zoom, 5, 45), { start: 15, end: 21 });
  assert.deepEqual(panDateRange(zoom, -99, 45), { start: 0, end: 6 });
  assert.deepEqual(panDateRange(zoom, 99, 45), { start: 38, end: 44 });
  // full-trip window cannot slide
  assert.deepEqual(panDateRange({ start: 0, end: 44 }, 3, 45),
    { start: 0, end: 44 });
});

test('Trip Viewer has its own start/end clip controller above the chart', () => {
  const html = read('index.html');
  for (const id of ['viewer-date-range', 'viewer-range-track',
    'viewer-range-window', 'viewer-range-start', 'viewer-range-end',
    'viewer-range-min', 'viewer-range-selected', 'viewer-range-max',
    'viewer-date-range-reset'])
    assert.match(html, new RegExp(`id="${id}"`), id);
  assert.ok(html.indexOf('id="viewer-date-range"')
    < html.indexOf('id="viewer-chart"'));
  // Current Trip controller retained
  assert.match(html, /id="date-range" class="date-range"/);
  assert.match(html, /id="range-window" tabindex="0"/);
  assert.match(html, /id="viewer-range-window" tabindex="0"/);
});

test('shared controller: handles clip, window drag pans, reset/dblclick', () => {
  const app = read('app.js');
  assert.match(app, /function makeRangeController\(prefix, getFull, getRange, applyRange\)/);
  assert.match(app, /makeRangeController\('',\s*\n?\s*\(\) => fullMerged/);
  assert.match(app, /makeRangeController\('viewer-',\s*\n?\s*\(\) => viewerFullMerged/);
  assert.match(app, /bind\('range-start', 'start'\); bind\('range-end', 'end'\);\s*\n?\s*bind\('range-window', 'pan'\)/);
  assert.match(app, /panDateRange\(drag\.range,/);
  assert.match(app, /panDateRange\(range, d, getFull\(\)\.length\)/); // keyboard slide
  assert.match(app, /addEventListener\('dblclick'/);
  // viewer slices by its range and offsets model alignment by the clip
  assert.match(app, /viewerFullMerged\.slice\(viewerDateRange\.start,/);
  assert.match(app, /displayStartIndex: win\.startIndex \+ viewerDateRange\.start/);
  assert.match(app, /displayStartIndex: win\.startIndex \+ dateRange\.start/);
  // switching viewer trip resets to full trip
  assert.match(app, /viewerRangeTripId !== trip\.id/);
});

test('range window is draggable without scroll hijack; sw bumped', () => {
  const css = read('styles.css');
  assert.match(css, /\.range-window\{[^}]*cursor:grab;touch-action:none\}/);
  assert.match(css, /\.date-range\{/);
  assert.match(read('sw.js'), /altitude-app-v124/);
});
