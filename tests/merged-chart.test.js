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
  const order = ['1 - Altitudes', '2 - SpO2 + HRV', '3 - Resting-HR strain',
    '4 - Feeling'].map(x => html.indexOf(x));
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
  assert.deepEqual(future.lines, ['○ SpO2 —', '◆ HRV —']);
  const dec14 = panelTooltip('spo2-hrv', { date: '2026-12-14' }, ctx);
  assert.match(dec14.lines[1], /◆ HRV 31 ms · RHR elevated \(\+4–7\) \(\+7 vs baseline\)/);
  const strain = panelTooltip('strain', { date: '2026-12-14' }, ctx);
  assert.match(strain.lines[0], /● Resting HR 61 bpm · \+7 vs baseline 55 — elevated \(\+4–7\)/);
  // Mark Dec 17: strain text states meaning, never the color name.
  assert.doesNotMatch(dec14.lines[1] + strain.lines[0], /amber|\bred\b|\bmed\b/);
  for (const panel of MERGED_PANELS) {
    const d = panelTooltip(panel, { date: '2026-12-14' },
      { ...ctx, altitudeDetail: { title: 'x', lines: ['a','b','c','d','e'] } });
    assert.ok(d.lines.length <= (panel === 'altitude' ? 5 : 3), panel);
  }
});

test('SpO2+HRV tooltip shows ALL points: 3-4 SpO2 readings + HRV', () => {
  // Mark Dec 17: days with 3 SpO2 ratings dropped HRV from the
  // tooltip (title+3 cap) though HRV was drawn. Dec 13 real shape:
  // morning/post-hike/post-nap + Garmin HRV 39.
  const mk = (ts, spo2, pi, hr, context) => ({ timestamp: ts, spo2, pi, hr, context });
  const three = [
    mk('2026-12-13T07:30', 93, 5.3, 63, 'morning'),
    mk('2026-12-13T13:00', 86, 3.2, 84, 'post-hike'),
    mk('2026-12-13T16:00', 85, 7.7, 77, 'post-nap'),
  ];
  const ctx = { entries: three, checkins: SEED_GARMIN_CHECKINS, dates };
  const d = panelTooltip('spo2-hrv', { date: '2026-12-13' }, ctx);
  assert.equal(d.lines.length, 4);
  assert.match(d.lines[0], /SpO2 93%/);
  assert.match(d.lines[1], /SpO2 86%/);
  assert.match(d.lines[2], /SpO2 85%/);
  assert.match(d.lines[3], /◆ HRV 39 ms/);
  assert.equal(d.swatches.length, 4);
  assert.equal(d.swatches[3].shape, 'diamond');
  // app.js detailHtml re-caps via limitTooltip(d) — must not truncate.
  assert.deepEqual(limitTooltip(d).lines, d.lines);
  // 4 readings (Dec 14 shape) + HRV 31: all five lines survive.
  const four = [...three.map(e => ({ ...e,
      timestamp: e.timestamp.replace('12-13', '12-14') })),
    mk('2026-12-14T21:00', 85, 7.3, 71, 'evening')];
  const d4 = panelTooltip('spo2-hrv', { date: '2026-12-14' },
    { entries: four, checkins: SEED_GARMIN_CHECKINS, dates });
  assert.equal(d4.lines.length, 5);
  assert.match(d4.lines[4], /◆ HRV 31 ms/);
  assert.equal(d4.swatches.length, 5);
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

test('Dec17 tweaks: HRV right-justified, sloped dates, repeated ticks', () => {
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  // HRV label right-justified to right-axis values; dates slope 45°.
  assert.match(chart, /valuesRight - ctx\.measureText\(hrvTitle\)\.width/);
  assert.match(chart, /DATE_LABEL_ANGLE = Math\.PI \/ 4/);
  assert.match(chart, /ctx\.rotate\(DATE_LABEL_ANGLE\)/);
  // Feeling panel: 'feeling' label, worst 5 / best 1 left anchors,
  // no Altitude (ft), no repeated scale note.
  const feelingFn = chart.slice(chart.indexOf('export function drawFeelingChart'),
    chart.indexOf('function drawSelectionLine'));
  assert.match(feelingFn, /leftLabel: 'feeling'/);
  assert.match(feelingFn, /'worst 5'/);
  assert.match(feelingFn, /'best 1'/);
  assert.ok(!feelingFn.includes('1 best – 5 worst'));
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

test('Fremont Pass Dec12 assumed highpoint restored, dedupe vs planned-copy', async () => {
  const { mergePlannedActual } = await import('../trips.js');
  const { dayNodes, nodeKindFor, buildDayDetail } = await import('../chart.js');
  const { SEED_ACTUAL_DAYS } = await import('../seed-actuals.js');
  const planned = [{ date: '2026-12-12', label: 'Leadville', sleepFt: 10152, maxFt: 10152, kind: 'planned' }];
  const plannedCopy = { date: '2026-12-12', sleepFt: 10152, maxFt: 10152, kind: 'actual', source: 'workbook' };
  const seed = SEED_ACTUAL_DAYS.find(d => d.date === '2026-12-12');
  for (const actual of [[seed], [plannedCopy, seed], [seed, plannedCopy]]) {
    const [day] = mergePlannedActual(planned, actual);
    assert.equal(day.actualMaxFt, 11318);
    assert.equal(nodeKindFor(day, 'highpoint', '2026-12-17'), 'assumed');
    assert.equal(nodeKindFor(day, 'sleep', '2026-12-17'), 'recorded');
    const node = dayNodes([day], { today: '2026-12-17' })
      .find(n => n.series === 'highpoint' && n.primary);
    assert.deepEqual([node.valueFt, node.kind], [11318, 'assumed']);
    assert.match(buildDayDetail(day, { today: '2026-12-17' }).lines[1],
      /Highpoint: 11,318 ft assumed — Fremont Pass$/);
  }
});

test('feeling: no-data disclaimer when empty, gaps discontinuous', async () => {
  const { feelingRuns, feelingSeries } = await import('../chart.js');
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  assert.ok(chart.includes('No feeling readings in this trip range yet.'));
  const dates = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
  const pts = feelingSeries([
    { date: '2026-12-14', context: 'evening', answers: { headache: 2 }, composite: 2 },
    { date: '2026-12-15', context: 'morning', answers: { headache: 3 }, composite: 3 },
    { date: '2026-12-17', context: 'morning', answers: { headache: 2 }, composite: 2 },
  ], dates).points;
  assert.deepEqual(feelingRuns(pts).map(r => r.map(p => p.date)),
    [['2026-12-14', '2026-12-15'], ['2026-12-17']]);
  assert.deepEqual(feelingRuns([]), []);
});

test('per-panel accordion legends with descriptions + checkboxes', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('id="layer-toggles"'));
  assert.ok(!html.includes('legend / layers'));
  for (const name of ['1 - Altitudes','2 - SpO2 + HRV','3 - Resting-HR strain','4 - Feeling'])
    assert.ok(html.includes(`<summary>${name}</summary>`), name);
  for (const panel of ['altitude', 'spo2-hrv', 'strain', 'feeling']) {
    assert.match(html, new RegExp(`<details class="graph-section" data-graph-section="${panel}" open><summary>[^<]+</summary><details class="panel-legend" data-panel-legend="${panel}"><summary>Legend</summary>`));
  }
  // Title arrow hides/shows whole graph section; indented Legend child
  // arrow expands display options between title and graph (Mark Dec 17).
  assert.ok(!html.includes('panel-head'));
  assert.ok(!html.includes('legend</summary>'));
  const pos = x => html.indexOf(x);
  assert.ok(pos('data-panel-legend="altitude"') < pos('id="trip-chart"'));
  assert.ok(pos('data-panel-legend="spo2-hrv"') < pos('id="spo2-chart"'));
  assert.ok(pos('data-panel-legend="strain"') < pos('id="strain-chart"'));
  assert.ok(pos('data-panel-legend="feeling"') < pos('id="feeling-chart"'));
  assert.ok(pos('data-panel-legend="feeling"') < pos('id="feeling-categories"'));
  for (const layer of ['sa', 'ca', 'sleep', 'highpoint', 'aa', 'spo2', 'watch'])
    assert.match(html, new RegExp(`data-layer="${layer}"[^>]*>[\\s\\S]{0,1200}<strong>`));
  // Feeling: mode radios, no redundant Feeling checkbox toggle.
  assert.match(html, /name="feeling-mode" value="stacked"[^>]*>[\s\S]{0,600}<strong>Stacked areas<\/strong>/);
  assert.match(html, /name="feeling-mode" value="individual"[^>]*>[\s\S]{0,600}<strong>Individual lines<\/strong>/);
  assert.ok(!html.includes('data-layer="symptoms"'));
  for (const cls of ['filled-circle','half-circle','hollow-circle','filled-triangle','half-triangle','x-mark','filled-diamond'])
    assert.ok(html.includes(`sample ${cls}`), cls);
  assert.ok(html.includes('--c:#fb923c') && html.includes('--c:#ef4444') && html.includes('--c:#4ade80')); // strain samples, strongly differentiated
  assert.ok(html.includes('hollow-diamond') && html.includes('elevated (+4–7)'));
  assert.ok(!html.includes('(secondary)') && !html.includes('Corrected decay'));
  assert.ok(html.indexOf('data-layer="aa"') < html.indexOf('data-layer="sleep"')); // SA/CA/AA grouped
  assert.ok(html.includes('SA — sleeping allowance') && html.includes('CA — climbing allowance') && html.includes('AA — acclimatization altitude'));
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.graph-section>summary\{[^}]*min-height:44px/);
  assert.match(css, /\.panel-legend\{margin:0 0 2px 22px\}/);
  assert.match(css, /\.panel-legend summary::before\{[^}]*transition:transform/);
  assert.match(css, /\.panel-legend\[open\] summary::before\{transform:rotate\(90deg\)\}/);
});

test('feeling legend categories exact labels/order with swatches+checkboxes', async () => {
  const { FEELING_CATEGORIES } = await import('../chart.js');
  assert.deepEqual(FEELING_CATEGORIES.map(c => c.label),
    ['Headache','Nausea/appetite','Dizziness','Fatigue','Poor sleep',
     'Breathlessness at rest','Cough','Low mood/overall']); // no Exertion (unasked, removed Dec 17); sleep/mood named as badness so taller=worse
  assert.ok(FEELING_CATEGORIES.every(c => /^#[0-9a-f]{6}$/i.test(c.color)));
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /data-feeling-cat/);
  assert.match(app, /data-feeling-swatch/);
});
