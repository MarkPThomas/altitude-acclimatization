import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LAYERS, normalizeLayers, spo2PointDetail, hitTestSpo2Point,
  watchSeries, watchPointDetail } from '../chart.js';
import { normalizeCheckin, checkinsToCsv } from '../checkins.js';
import { normalizeEntry, entriesToCsv, parseCsv } from '../store.js';

test('headings renamed, same layer control repeated, no day bullet list', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /Model vs|model vs logged|Trips - planned/);
  assert.match(html, /<h2>Current Trip<\/h2>/);
  assert.match(html, /<h2>Trip Viewer<\/h2>/);
  assert.equal((html.match(/layer-toggles-clone/g) || []).length, 1); // Viewer only; Current has the one control
  assert.equal((html.match(/<h2>Current Trip<\/h2>/g) || []).length, 1);
  assert.doesNotMatch(html, /<details id="viewer-days-details">/); assert.doesNotMatch(html, /<details id="trip-days-details">/); assert.doesNotMatch(html, /recorded panels/); assert.doesNotMatch(html, /id="chart"/);
  assert.doesNotMatch(html, /trip-days-details/);
  assert.ok(LAYERS.some(l => l.key === 'watch'));
  assert.equal(normalizeLayers(null).watch, true);
});

test('spo2 tooltip detail + hit test', () => {
  const pt = { date: '2026-12-14', spo2: 91, pi: 5.2, hr: 77, suspect: false,
    contextLabel: 'midday', x: 100, y: 50,
    entry: { timestamp: '2026-12-14T13:41', contextCategory: 'awake',
      context: 'resting', symptoms: 'cough', notes: 'warm hand' } };
  const d = spo2PointDetail(pt);
  assert.match(d.lines.join(' '), /● SpO2 91% \(PI reliable\) · pulse HR 77 bpm · PI 5\.2%/);
  assert.match(d.lines.join(' '), /13:41/);
  assert.match(d.lines.join(' '), /cough/);
  assert.equal(hitTestSpo2Point([pt], 108, 55), pt);
  assert.equal(hitTestSpo2Point([pt], 200, 55), null);
});

test('overnight HRV/resting HR: checkin+entry+CSV, blank seed, series', () => {
  const c = normalizeCheckin({ date: '2026-12-15', context: 'morning',
    answers: { headache: 2 }, overnightHrvMs: '42', restingHr: '68' });
  assert.equal(c.overnightHrvMs, 42);
  assert.equal(c.overnightRestingHrBpm, 68);
  assert.match(checkinsToCsv([c]), /overnightHrvMs/);
  const e = normalizeEntry({ timestamp: '2026-12-14T07:30', spo2: 90,
    HRV: '38', 'Resting HR': '72' });
  assert.equal(e.overnightHrvMs, 38);
  assert.equal(e.overnightRestingHrBpm, 72);
  const back = parseCsv(entriesToCsv([e]))[0];
  assert.equal(normalizeEntry(back).overnightHrvMs, 38);
  const blank = watchSeries([], [], ['2026-12-15']);
  assert.deepEqual(blank.points, []);
  const s = watchSeries([c], [e], ['2026-12-14', '2026-12-15']);
  assert.equal(s.points.length, 2);
  assert.equal(s.points[1].overnightRestingHrBpm, 68);
  assert.match(watchPointDetail(s.points[1]).lines[0], /HRV 42 ms · resting HR 68 bpm/);
});
