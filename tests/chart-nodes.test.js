// Day-node query (Mark, Dec 15): sleep/highpoint nodes per day,
// filled=recorded / hollow=planned / half=assumed; derived SA/CA/AA
// smooth with no nodes; hover/pin detail carries recorded data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayNodes, nodeKindFor, hitTestNode, buildDayDetail,
         DERIVED_SERIES, NODE_STYLE } from '../chart.js';
import { mergePlannedActual, normalizeDay } from '../trips.js';

const planned = [
  ['2026-12-13', 10152, 14000], ['2026-12-14', 10152, 10152],
  ['2026-12-20', 9350, 15459],
].map(([date, sleepFt, maxFt], i) => normalizeDay(
  { id: `np${i}`, date, sleepFt, maxFt, kind: 'planned', label: 'Leadville' }));
const actual = [
  normalizeDay({ id: 'na1', date: '2026-12-13', sleepFt: 10152,
    maxFt: 10400, kind: 'actual', source: 'phone', notes: 'Turquoise Lake' }),
  normalizeDay({ id: 'na2', date: '2026-12-01', sleepFt: 50, maxFt: 50,
    kind: 'actual', source: 'seed-assumed' }),
];
const merged = mergePlannedActual(planned, actual);
const TODAY = '2026-12-15';

test('nodes: recorded filled, past-unlogged assumed, future planned hollow', () => {
  const nodes = dayNodes(merged, { today: TODAY });
  const by = (date, series, primary = true) => nodes.find(n =>
    n.date === date && n.series === series && n.primary === primary);
  assert.equal(by('2026-12-13', 'sleep').kind, 'recorded');
  assert.equal(by('2026-12-13', 'highpoint').kind, 'recorded');
  assert.equal(by('2026-12-13', 'highpoint').valueFt, 10400);
  // Duplicated instance (Dec 17): NO old planned node beside a recorded day.
  assert.equal(by('2026-12-13', 'highpoint', false), undefined);
  assert.equal(nodes.filter(n => n.date === '2026-12-13').length, 2);
  // Past day, no actual: plan stands in, half/assumed.
  assert.equal(by('2026-12-14', 'sleep').kind, 'assumed');
  // Future day: planned hollow.
  assert.equal(by('2026-12-20', 'sleep').kind, 'planned');
  assert.equal(by('2026-12-20', 'highpoint').valueFt, 15459);
  // Seed-assumed actual is assumed, not recorded.
  assert.equal(by('2026-12-01', 'sleep').kind, 'assumed');
  assert.equal(nodeKindFor(merged[1], 'sleep', TODAY), 'recorded');
  // Layer gating: sleep off -> no sleep nodes; planned off -> no hollow.
  assert.ok(dayNodes(merged, { today: TODAY, layers: { sleep: false } })
    .every(n => n.series !== 'sleep'));
  // Future instance days are planned-valued hollow nodes, gated by their
  // own sleep/highpoint layer, not a planned-overlay layer.
  assert.ok(dayNodes(merged, { today: TODAY, layers: { planned: false } })
    .some(n => n.kind === 'planned'));
  // Shapes distinct; derived curves are not node series.
  assert.notEqual(NODE_STYLE.sleep.shape, NODE_STYLE.highpoint.shape);
  assert.deepEqual(DERIVED_SERIES, ['sa', 'ca', 'aa']);
  assert.ok(nodes.every(n => ['sleep', 'highpoint'].includes(n.series)));
});

test('hit test: nearest node within radius, null outside', () => {
  const nodes = [{ index: 0, x: 100, y: 50 }, { index: 1, x: 130, y: 50 }];
  assert.equal(hitTestNode(nodes, 104, 53).index, 0);
  assert.equal(hitTestNode(nodes, 128, 50).index, 1);
  assert.equal(hitTestNode(nodes, 300, 300), null);
  assert.equal(hitTestNode([], 0, 0), null);
});

test('day detail: sleep+highpoint, planned vs recorded, SpO2/feeling/source', () => {
  const day = merged.find(d => d.date === '2026-12-13');
  const detail = buildDayDetail(day, { today: TODAY, saFt: 12888,
    caFt: 16888, aaFt: 4500, plannedSaFt: 12000, plannedCaFt: 16000,
    entries: [{ timestamp: '2026-12-13T17:23:00', spo2: 86, pi: 3.2,
      hr: 84, contextCategory: 'post-exertion', symptoms: 'cold fingers' },
      { timestamp: '2026-12-14T07:24:00', spo2: 81, pi: 7.4, hr: 69 }],
    checkins: [{ date: '2026-12-13', context: 'evening', composite: 2.4,
      note: 'tired' }] });
  assert.match(detail.title, /2026-12-13.*recorded/);
  const text = detail.lines.join('\n');
  assert.match(text, /Sleep: 10,152 ft recorded/);
  assert.match(text, /Highpoint: 10,400 ft recorded/); assert.doesNotMatch(text, /planned 14,000|Original planned/);
  // Each entry its own line (Mark, Dec 17): SA / CA / AA never share.
  assert.match(text, /^— SA can sleep at 12,888 ft$/m);
  assert.match(text, /^— CA can climb to 16,888 ft$/m);
  assert.match(text, /^— AA 4,500 ft$/m);
  assert.doesNotMatch(text, /SA can sleep at .*· CA/);
  // Sleep/highpoint + SA/CA/AA swatches match graph shape/fill/color.
  assert.deepEqual(detail.swatches.slice(0, 5), [
    { shape: 'circle', color: '#1fae6b', pattern: 'filled' },
    { shape: 'triangle', color: '#e80', pattern: 'filled' },
    { shape: 'line', color: '#1fae6b', pattern: 'line', width: 3.5, alpha: 1 },
    { shape: 'line', color: '#8b3dff', pattern: 'line', width: 3.5, alpha: 1 },
    { shape: 'line', color: '#5b8db8', pattern: 'line', width: 1.25, alpha: 0.45 }]);
  assert.equal(detail.swatches.length, detail.lines.length);
  assert.match(text, /Source: phone/);
  assert.match(text, /Note: Turquoise Lake/);
  assert.match(text, /SpO2 86% · PI 3\.2% · HR 84 · 17:23 · post-exertion/);
  assert.doesNotMatch(text, /81%/); // other day's entry excluded
  assert.match(text, /Feeling evening: composite 2\.4\/5 · tired/);
  // Future planned day: planned wording, no recorded-data complaint.
  const future = buildDayDetail(merged.find(d => d.date === '2026-12-20'),
    { today: TODAY });
  assert.match(future.title, /planned/);
  assert.match(future.lines.join('\n'), /Sleep: 9,350 ft planned/);
  assert.doesNotMatch(future.lines.join('\n'), /No SpO2/);
});

test('UI wiring: tooltip + pin slider, NO readout block, accessible table', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  for (const id of ['trip-tooltip',
                    'day-slider-handle'])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!html.includes('node-readout')); // Mark: no persistent text block
  assert.ok(!app.includes('showReadout'));
  assert.doesNotMatch(html, /Day table/);
    assert.match(app, /attachMergedPanel\('#trip-chart'/); // hover anywhere snaps day
  assert.match(app, /pinnedDay\[canvas\.id\]/);
  assert.match(app, /<table>/);
  assert.doesNotMatch(app, /trip-days'\)\.innerHTML = '<ul>'/);
  // Derived curves drawn smooth in both charts.
  assert.ok((chart.match(/smooth(?:Line|PastFuture)\(ctx, align\(/g) || []).length >= 6);
  assert.match(chart, /Derived SA\/CA\/AA: smooth curves, no nodes/);
});

import { feelingSeries, FEELING_CATEGORIES } from '../chart.js';
test('feeling subplot: stacked normalized on 1-5, individual values, toggles', () => {
  const dates = ['2026-12-13', '2026-12-14', '2026-12-20'];
  const checkins = [
    { date: '2026-12-13', context: 'morning', composite: 3,
      answers: { headache: 3, fatigue: 5, sleepQuality: 4 } },
    { date: '2026-12-13', context: 'evening', composite: 2,
      answers: { headache: 1, fatigue: 3, exertion: 4 } },
    { date: '2026-12-20', context: 'midday', composite: 1,
      answers: { headache: 1, fatigue: 1 } },
    { date: '2026-12-25', context: 'morning', composite: 5,
      answers: { headache: 5 } }, // outside axis: excluded
  ];
  const stacked = feelingSeries(checkins, dates, {});
  assert.equal(stacked.mode, 'stacked');
  assert.equal(stacked.points.length, 3);
  assert.equal(stacked.categories.length, FEELING_CATEGORIES.length);
  // Context offsets within the day axis.
  assert.equal(stacked.points[0].xIndex, -0.25);
  assert.equal(stacked.points[1].xIndex, 0.25);
  // Stack top within 1..5, bands contiguous from baseline 1.
  for (const pt of stacked.points) {
    assert.ok(pt.stackTop >= 1 && pt.stackTop <= 5);
    let base = 1;
    for (const band of pt.stack) {
      assert.ok(Math.abs(band.base - base) < 1e-9);
      assert.ok(band.top >= band.base);
      base = band.top;
    }
    assert.ok(Math.abs(base - pt.stackTop) < 1e-9);
  }
  // All-1s check-in stacks to exactly 1 (best).
  assert.equal(stacked.points[2].stackTop, 1);
  // Category toggle removes it from stack + individual values.
  const noFatigue = feelingSeries(checkins, dates,
    { mode: 'individual', categories: { fatigue: false } });
  assert.equal(noFatigue.mode, 'individual');
  assert.ok(noFatigue.categories.every(c => c.key !== 'fatigue'));
  assert.equal(noFatigue.points[0].values.fatigue, undefined);
  assert.equal(noFatigue.points[0].values.headache, 3);
  // UI wiring: subplot canvas + mode/category controls + hover sync.
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const id of ['feeling-chart', 'feeling-categories', 'feeling-tooltip'])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /name="feeling-mode" value="stacked"/);
  assert.match(html, /name="feeling-mode" value="individual"/);
  assert.match(html, /Stacked areas/); assert.match(html, /Individual lines/);
  assert.doesNotMatch(html, /data-layer="symptoms"/);
  assert.doesNotMatch(html, /circle fill\/color = strain vs baseline/); assert.match(html, /baseline \(own median RHR\)/);
  assert.match(app, /drawFeelingChart/);
  assert.match(app, /hoverDay = idx; drawPanels\(\)/);
});
