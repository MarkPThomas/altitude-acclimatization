import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MERGED_PANELS, limitTooltip, panelTooltip, strainSeries,
  strainLevel, rhrBaseline } from '../chart.js';
import { SEED_GARMIN_CHECKINS } from '../seed-garmin.js';

const dates = [];
for (let d = new Date(2026, 11, 11); d <= new Date(2027, 0, 24); d.setDate(d.getDate() + 1))
  dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);

test('merged order Altitude/SpO2+HRV/strain/Feeling in HTML', () => {
  assert.deepEqual(MERGED_PANELS, ['altitude', 'spo2-hrv', 'strain', 'feeling']);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const order = ['1 · Altitude', '2 · SpO2 + HRV', '3 · Resting-HR strain',
    '4 · Feeling'].map(x => html.indexOf(x));
  assert.ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])));
  assert.ok(html.includes('id="strain-chart" class="subplot thin"'));
});

test('seeded Garmin strain: baseline median, Dec14 amber', () => {
  const { points, baseline } = strainSeries(SEED_GARMIN_CHECKINS, [], dates);
  // Dec 10 pre-trip excluded by display dates; Dec11-16 RHR 53,52,55,61,56,54
  assert.deepEqual(points.map(p => [p.date, p.overnightRestingHrBpm]),
    [['2026-12-11', 53], ['2026-12-12', 52], ['2026-12-13', 55],
     ['2026-12-14', 61], ['2026-12-15', 56], ['2026-12-16', 54]]);
  assert.equal(baseline, 54.5);
  assert.equal(points.find(p => p.date === '2026-12-14').level, 'amber'); // +6.5
  assert.equal(strainLevel(3.9), 'normal');
  assert.equal(strainLevel(4), 'amber');
  assert.equal(strainLevel(8), 'red');
  assert.equal(rhrBaseline([]), null);
});

test('panel tooltips max 4 lines, future heart fields —', () => {
  assert.equal(limitTooltip({ title: 't', lines: ['1','2','3','4','5'] }).lines.length, 3);
  const ctx = { entries: [], checkins: SEED_GARMIN_CHECKINS, dates };
  const future = panelTooltip('spo2-hrv', { date: '2027-01-12' }, ctx);
  assert.deepEqual(future.lines, ['SpO2 —', 'HRV —']);
  const dec14 = panelTooltip('spo2-hrv', { date: '2026-12-14' }, ctx);
  assert.match(dec14.lines[1], /HRV 31 ms · RHR \+7 \(amber\)/);
  const strain = panelTooltip('strain', { date: '2026-12-14' }, ctx);
  assert.match(strain.lines[0], /Resting HR 61 bpm · \+7 vs baseline 55 \(amber\)/);
  for (const panel of MERGED_PANELS) {
    const d = panelTooltip(panel, { date: '2026-12-14' },
      { ...ctx, altitudeDetail: { title: 'x', lines: ['a','b','c','d','e'] } });
    assert.ok(d.lines.length <= 3, panel);
  }
});

test('hover snap all panels, click pin/unpin, dashed vs solid', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const id of ['#trip-chart', '#spo2-chart', '#strain-chart', '#feeling-chart'])
    assert.ok(app.includes(`attachMergedPanel('${id}'`), id);
  assert.match(app, /pinnedDay\['trip-chart'\] === idx && pinnedPanel === panel/);
  assert.match(app, /tooltip\.addEventListener\('click', unpin\)/);
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  assert.match(chart, /setLineDash\(pinned \? \[\] : \[5, 4\]\)/);
  assert.match(chart, /export function drawStrainChart/);
  // Pulse/resting HR not drawn in SpO2 panel anymore.
  const spo2Fn = chart.slice(chart.indexOf('export function drawSpo2Chart'));
  assert.ok(!spo2Fn.includes('pulse-hr') && !spo2Fn.includes('resting-hr'));
});

test('Dec17 tweaks: HRV title left, feeling label, repeated date ticks', () => {
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  // HRV title beside SpO2 title, not anchored to right edge.
  assert.match(chart, /titleX = pad\.l \+ ctx\.measureText\(spo2Title\)\.width \+ 24/);
  assert.ok(!chart.includes("W - pad.r - 110"));
  // Feeling panel: own label, centered scale note, no Altitude (ft).
  const feelingFn = chart.slice(chart.indexOf('export function drawFeelingChart'),
    chart.indexOf('function drawSelectionLine'));
  assert.match(feelingFn, /leftLabel: 'feeling 1–5'/);
  assert.match(feelingFn, /rightAlign: 'center'/);
  assert.ok(!feelingFn.includes('Altitude ('));
  // Major date ticks repeat on every merged panel; today pill bottom only.
  assert.equal((app.match(/showDateAxis: true/g) || []).length, 4);
  assert.match(app, /showTodayLabel: false/);
  assert.match(chart, /opts\.showTodayLabel === false/);
});

test('feeling panel: unanswered (Garmin-seeded) check-ins do not plot as 1', async () => {
  const { feelingSeries } = await import('../chart.js');
  const dates = ['2026-12-14', '2026-12-15'];
  const pts = feelingSeries([
    { date: '2026-12-14', context: 'morning', answers: {}, composite: null },
    { date: '2026-12-15', context: 'evening', answers: { headache: 3 }, composite: 3 },
  ], dates).points;
  assert.deepEqual(pts.map(p => p.date), ['2026-12-15']);
});
