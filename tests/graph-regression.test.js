import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../chart.js';
import { SEED_GARMIN_CHECKINS } from '../seed-garmin.js';
import { SEED_ACTUAL_DAYS } from '../seed-actuals.js';
import { mergePlannedActual } from '../trips.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const chartSrc = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

const dates = [];
for (let d = new Date(2026, 11, 11); d <= new Date(2027, 0, 24); d.setDate(d.getDate() + 1))
  dates.push(d.toISOString().slice(0, 10));
const merged = dates.map((date, i) => ({
  date, plannedSleepFt: 9000 + i * 100, plannedMaxFt: 10000 + i * 100,
  actualSleepFt: i < 7 ? 5280 + i * 700 : null,
  actualMaxFt: i < 7 ? 6000 + i * 800 : null,
  sleepSource: i < 7 ? 'recorded' : null, maxSource: i === 1 ? 'seed-assumed' : 'recorded',
}));
const model = dates.map((date, i) => ({ date, saFt: 12000 + i * 80, caFt: 16000 + i * 80, aaEffectiveFt: 8000 + i * 60 }));
const entries = [
  { timestamp: '2026-12-12T07:30', spo2: 95, pi: 5, hr: 70, context: 'morning' },
  { timestamp: '2026-12-13T13:00', spo2: 86, pi: 3.2, hr: 84, context: 'post-hike' },
  { timestamp: '2026-12-14T13:00', spo2: 90, pi: 2.1, hr: 72, context: 'midday' },
  { timestamp: '2026-12-15T21:00', spo2: 92, pi: 7.3, hr: 83, context: 'evening' },
];
const checkins = [...SEED_GARMIN_CHECKINS,
  { date: '2026-12-15', context: 'evening', answers: { headache: 2, fatigue: 3, sleepQuality: 4, mood: 2 }, composite: 2.75 },
  { date: '2026-12-16', context: 'morning', answers: { headache: 1, fatigue: 2, sleepQuality: 2, mood: 1 }, composite: 1.5 }];

function mockCanvas(width = 800) {
  const texts = [], dashes = [], strokes = [];
  const ctx = new Proxy({ texts, dashes, strokes,
    measureText: t => ({ width: String(t).length * 6 }),
    fillText: (t, x, y) => texts.push({ t: String(t), x, y, align: ctx.textAlign }),
    setLineDash: d => dashes.push([...d]),
    stroke: () => strokes.push(ctx.strokeStyle),
  }, { get: (o, k) => k in o ? o[k] : () => {}, set: (o, k, v) => (o[k] = v, true) });
  return { clientWidth: width, clientHeight: 260, width: 0, height: 0,
    getContext: () => ctx, _ctx: ctx };
}
const drawAll = (opts = {}) => {
  const w = opts.width || 800;
  const c = { alt: mockCanvas(w), spo2: mockCanvas(w), strain: mockCanvas(w), feeling: mockCanvas(w) };
  const o = { today: '2026-12-17', selectedIndex: 3, showDateAxis: true, ...opts };
  C.drawTripChart(c.alt, merged, model, model, entries, checkins, o);
  C.drawSpo2Chart(c.spo2, merged, entries, { ...o, checkins });
  C.drawStrainChart(c.strain, merged, entries, { ...o, checkins });
  C.drawFeelingChart(c.feeling, merged, checkins, o);
  return c;
};

test('regression: SW version + shell includes every panel module', () => {
  assert.match(sw, /altitude-app-v131/);
  for (const f of ['chart.js', 'app.js', 'seed-actuals.js', 'seed-garmin.js', 'connect.js'])
    assert.ok(sw.includes(f), f);
});

test('regression: four panels, title accordions, sticky range order', () => {
  assert.deepEqual(C.MERGED_PANELS, ['altitude', 'spo2-hrv', 'strain', 'feeling']);
  const pos = x => html.indexOf(x);
  assert.ok(pos('id="date-range"') < pos('1 - Altitudes'));
  for (const [title, canvas] of [['1 - Altitudes', 'trip-chart'], ['2 - SpO2 + HRV', 'spo2-chart'],
    ['3 - Resting-HR strain', 'strain-chart'], ['4 - Feeling', 'feeling-chart']]) {
    assert.ok(html.includes(`<summary>${title}</summary>`), title);
    assert.ok(pos(title) < pos(`id="${canvas}"`), title);
  }
  assert.match(css, /#date-range\{position:sticky;top:0/);
  assert.match(css, /\.panel-legend\[open\] summary::before\{transform:rotate\(90deg\)\}/);
  assert.ok(!html.includes('panel-head') && !html.includes('legend / layers'));
});

test('regression: legends exact, no dropped/renamed items', () => {
  for (const s of ['SA — sleeping allowance', 'CA — climbing allowance',
    'AA — acclimatization altitude', 'recorded / assumed / planned',
    'morning', 'midday', 'evening', 'HRV ms', 'normal', 'elevated (+4–7)',
    'high (≥+8)', 'baseline (own median RHR)', 'Stacked areas',
    'Individual lines', 'all bands'])
    assert.ok(html.includes(s), s);
  for (const s of ['Planned nodes', '(secondary)', 'Corrected decay',
    'circle fill/color = strain vs baseline', 'data-layer="symptoms"',
    'data-layer="planned"'])
    assert.ok(!html.includes(s), s);
  // Altitudes legend rows vertically centered; highpoint SVG = graph node
  assert.match(css, /\[data-panel-legend="altitude"\] label\{align-items:center\}/);
  for (const s of ['class="sample filled-triangle" viewBox="-7 -7 14 13"',
    'points="0,-6 6,5 -6,5" fill="#e80" stroke="#101418"',
    'points="0,-6 0,5 -6,5" fill="#e80"',
    'class="sample hollow-triangle" viewBox="-7 -7 14 13"'])
    assert.ok(html.includes(s), s);
  assert.ok(!css.includes('clip-path:polygon(50% 0,100% 100%,0 100%)'));
  assert.deepEqual(C.FEELING_CATEGORIES.map(c => c.label),
    ['Headache', 'Nausea/appetite', 'Dizziness', 'Fatigue', 'Poor sleep',
     'Breathlessness at rest', 'Cough', 'Low mood/overall']);
  assert.equal(new Set(C.FEELING_CATEGORIES.map(c => c.color)).size, 8);
  assert.ok(C.SPO2_SERIES.every(s => s.shape === 'circle'));
  assert.equal(new Set(C.SPO2_SERIES.map(s => s.color)).size, 3);
  assert.notEqual(C.STRAIN_COLORS.normal, C.STRAIN_COLORS.amber);
  assert.deepEqual(C.STRAIN_PATTERNS, { normal: 'hollow', amber: 'half', red: 'filled', unknown: 'hollow' });
});

test('regression: all panels draw, right-side scales present', () => {
  const c = drawAll();
  const texts = k => c[k]._ctx.texts.map(x => x.t);
  // altitude: left+right ft ticks (same values twice), SA/CA/AA curves drawn
  assert.ok(texts('alt').filter(t => /ft|k/.test(t)).length >= 8);
  assert.ok(c.alt._chartGeom && c.alt._dayNodes?.length > 0);
  // spo2: % left, HRV right values + right-justified title
  assert.ok(texts('spo2').some(t => t.endsWith('%')));
  assert.ok(texts('spo2').includes('● SpO2 % (70–100)'));
  assert.ok(texts('spo2').includes('HRV ms ◆'));
  assert.ok(c.spo2._spo2Points.some(p => p.kind === 'hrv'));
  assert.ok(c.spo2._spo2Points.some(p => p.spo2 === 95));
  // strain: baseline + right RHR scale
  assert.ok(texts('strain').some(t => /Resting HR bpm · baseline 55/.test(t)));  // display rounds 54.5
  assert.ok(texts('strain').includes('● RHR bpm'));
  assert.equal(c.strain._strainGeom.baseline, 54.5);
  // feeling: feeling label, worst/best anchors, right 1-5, no altitude label
  assert.ok(texts('feeling').includes('feeling'));
  assert.ok(texts('feeling').includes('worst 5') && texts('feeling').includes('best 1'));
  assert.ok(!texts('feeling').some(t => /Altitude|1 best/.test(t)));
  for (const k of Object.keys(c)) assert.ok(c[k]._ctx.texts.length > 5, k);
});

test('regression: hover dashed / pinned solid, snap + pin wiring', () => {
  const hover = drawAll({ selectedPinned: false });
  const pinned = drawAll({ selectedPinned: true });
  for (const k of Object.keys(hover)) {
    assert.ok(hover[k]._ctx.dashes.some(d => d.join() === '5,4'), `${k} hover dashed`);
    assert.ok(pinned[k]._ctx.dashes.some(d => d.length === 0), `${k} pinned solid`);
  }
  for (const id of ['trip-chart', 'spo2-chart', 'strain-chart', 'feeling-chart'])
    assert.ok(app.includes(`attachMergedPanel('#${id}'`), id);
  assert.match(app, /tooltip\.addEventListener\('click', unpin\)/);
  assert.equal((app.match(/showDateAxis: true/g) || []).length, 4);
  assert.equal(C.DATE_LABEL_ANGLE, Math.PI / 4);
});

test('regression: tooltips panel-scoped, max lines, swatch prefixes', () => {
  const ctx = { entries, checkins, dates };
  for (const panel of C.MERGED_PANELS) {
    const d = C.panelTooltip(panel, { date: '2026-12-14' },
      { ...ctx, altitudeDetail: { title: 'x', lines: ['a', 'b', 'c', 'd', 'e'] } });
    assert.ok(d.lines.length <= (panel === 'altitude' ? 5 : 3), panel);
  }
  assert.match(C.panelTooltip('spo2-hrv', { date: '2026-12-14' }, ctx).lines[0], /^✕ SpO2 90%.*unreliable/);
  assert.match(C.panelTooltip('spo2-hrv', { date: '2026-12-14' }, ctx).lines[1], /^◆ HRV 31 ms/);
  assert.deepEqual(C.panelTooltip('spo2-hrv', { date: '2027-01-12' }, ctx).lines,
    ['○ SpO2 —', '◆ HRV —']);
  // Tooltip swatches colored/filled as drawn (Mark, Dec 17), not white:
  // Dec 14 suspect SpO2 = red X, HRV diamond = amber strain filled,
  // resting-HR circle = amber strain half; evening orb = violet filled;
  // missing = hollow gray. app.js renders them as inline SVG.
  const d14 = C.panelTooltip('spo2-hrv', { date: '2026-12-14' }, ctx);
  assert.deepEqual(d14.swatches, [
    { shape: 'cross', color: '#c33', pattern: 'cross' },
    { shape: 'diamond', color: C.STRAIN_COLORS.amber, pattern: 'filled' }]);
  assert.deepEqual(C.panelTooltip('strain', { date: '2026-12-14' }, ctx).swatches,
    [{ shape: 'circle', color: C.STRAIN_COLORS.amber, pattern: 'half' }]);
  assert.deepEqual(C.panelTooltip('spo2-hrv', { date: '2026-12-15' }, ctx).swatches[0],
    { shape: 'circle', color: '#a78bfa', pattern: 'filled' }); // evening violet
  assert.deepEqual(C.panelTooltip('spo2-hrv', { date: '2026-12-12' }, ctx).swatches[0],
    { shape: 'circle', color: '#34d399', pattern: 'filled' }); // morning teal
  assert.deepEqual(C.panelTooltip('spo2-hrv', { date: '2027-01-12' }, ctx).swatches,
    [{ shape: 'circle', color: '#888', pattern: 'hollow' },
     { shape: 'diamond', color: '#888', pattern: 'hollow' }]);
  assert.match(app, /ttSwatchSvg\(d\.swatches/);
  assert.match(css, /\.tt-swatch\{/);
  // Altitude THEN source in hover detail (Mark, Dec 17).
  const alt = C.buildDayDetail({ date: '2026-12-13', actualSleepFt: 10152,
    actualMaxFt: 10400, plannedSleepFt: 10152, plannedMaxFt: 14000 },
    { today: '2026-12-17' });
  assert.match(alt.lines[0], /^● Sleep: 10,152 ft recorded$/);
  assert.match(alt.lines[1], /^▲ Highpoint: 10,400 ft recorded$/);
  // SA/CA/AA each own line + line-color swatch; altitude cap title+5.
  const altFull = C.buildDayDetail({ date: '2026-12-13', actualSleepFt: 10152,
    actualMaxFt: 10400, plannedSleepFt: 10152, plannedMaxFt: 14000 },
    { today: '2026-12-17', saFt: 12888, caFt: 16888, aaFt: 4500 });
  const capped = C.panelTooltip('altitude', { date: '2026-12-13' },
    { altitudeDetail: altFull });
  assert.equal(capped.lines.length, 5);
  assert.match(capped.lines[2], /^— SA can sleep at 12,888 ft$/);
  assert.match(capped.lines[3], /^— CA can climb to 16,888 ft$/);
  assert.match(capped.lines[4], /^— AA 4,500 ft$/);
  assert.deepEqual(capped.swatches.map(x => [x.shape, x.color, x.pattern]), [
    ['circle', '#1fae6b', 'filled'], ['triangle', '#e80', 'filled'],
    ['line', '#1fae6b', 'line'], ['line', '#8b3dff', 'line'],
    ['line', '#5b8db8', 'line']]);
  // Planned nodes hollow, assumed half — as drawn.
  const fut = C.buildDayDetail({ date: '2027-01-10', plannedSleepFt: 9350,
    plannedMaxFt: 12000 }, { today: '2026-12-17' });
  assert.deepEqual(fut.swatches.map(x => x.pattern), ['hollow', 'hollow']);
  assert.match(app, /s\.shape === 'triangle'/);
  assert.match(app, /s\.shape === 'line'/);
  assert.match(C.piReliability(2.1), /unreliable|suspect/i);
  assert.match(C.piReliability(7), /reliable/i);
});

test('regression: date range clamp/pan/slice all panels same width', () => {
  assert.deepEqual(C.clampDateRange({ start: -9, end: 99 }, dates.length),
    { start: 0, end: dates.length - 1 });
  assert.deepEqual(C.panDateRange({ start: 2, end: 8 }, 100, dates.length),
    { start: dates.length - 7, end: dates.length - 1 });
  assert.deepEqual(C.panDateRange({ start: 2, end: 8 }, -100, dates.length), { start: 0, end: 6 });
  for (const id of ['range-start', 'range-end', 'range-window', 'range-reset'])
    assert.ok(html.includes(`id="${id}"`) || app.includes(id), id);
  assert.match(app, /clampDateRange|panDateRange/);
});

test('regression: provenance recorded/assumed/planned + Fremont', () => {
  const seed = SEED_ACTUAL_DAYS.find(d => d.date === '2026-12-12');
  const [day] = mergePlannedActual(
    [{ date: '2026-12-12', sleepFt: 10152, maxFt: 10152, kind: 'planned' }],
    [{ date: '2026-12-12', sleepFt: 10152, maxFt: 10152, kind: 'actual', source: 'workbook' }, seed]);
  assert.equal(day.actualMaxFt, 11318);
  assert.equal(C.nodeKindFor(day, 'highpoint', '2026-12-17'), 'assumed');
  assert.equal(C.nodeKindFor(day, 'sleep', '2026-12-17'), 'recorded');
  assert.equal(C.nodeKindFor({ date: '2027-01-10', plannedSleepFt: 1 }, 'sleep', '2026-12-17'), 'planned');
  const dec16 = SEED_ACTUAL_DAYS.find(d => d.date === '2026-12-16');
  const dec17 = SEED_ACTUAL_DAYS.find(d => d.date === '2026-12-17');
  assert.equal(dec16.sleepFt, 5280); assert.equal(dec17.sleepFt, 9350);
});

test('regression: SpO2 lines chronological, HRV/strain seeded values', () => {
  const { spo2Points } = C.combinedBloodSeries(entries, checkins, dates);
  for (const line of C.spo2Lines(spo2Points)) {
    const xs = line.points?.map(p => p.xIndex) || line.runs.flat().map(p => p.xIndex);
    assert.deepEqual(xs, [...xs].sort((a, b) => a - b), line.key || line.label);
  }
  const strain = C.strainSeries(checkins, [], dates);
  assert.deepEqual(strain.points.map(p => p.overnightRestingHrBpm), [53, 52, 55, 61, 56, 54, 58, 54, 51, 56, 57, 54, 59, 53, 59, 55, 53, 59, 54, 48, 56, 50]);
  assert.equal(strain.baseline, 54.5);
  assert.equal(C.strainLevel(3.99), 'normal');
  assert.equal(C.strainLevel(4), 'amber');
  assert.equal(C.strainLevel(8), 'red');
});

test('regression: feeling stacked + individual, gaps, no-data empty', () => {
  const stacked = C.feelingSeries(checkins, dates, { mode: 'stacked' });
  const indiv = C.feelingSeries(checkins, dates, { mode: 'individual' });
  assert.equal(stacked.mode, 'stacked'); assert.equal(indiv.mode, 'individual');
  assert.ok(stacked.points.length >= 2);
  assert.ok(stacked.points.every(p => p.stackTop >= 1 && p.stackTop <= 5));
  assert.deepEqual(C.feelingRuns([]), []);
  const empty = mockCanvas();
  C.drawFeelingChart(empty, merged, SEED_GARMIN_CHECKINS, { today: '2026-12-17' });
  assert.ok(empty._ctx.texts.some(x =>
    x.t === 'No feeling readings in this trip range yet.'));
  assert.equal(empty._feelingPoints.length, 0);
  // Narrow/phone: right axis dropped, so axis labels leave textAlign
  // 'right' — disclaimer must reset to left or it clips off-plot.
  const narrowEmpty = mockCanvas(390);
  C.drawFeelingChart(narrowEmpty, merged, SEED_GARMIN_CHECKINS, { today: '2026-12-17' });
  const disc = narrowEmpty._ctx.texts.find(x =>
    x.t === 'No feeling readings in this trip range yet.');
  assert.ok(disc && disc.align === 'left' && disc.x >= 52, JSON.stringify(disc));
  // Panel 4 always visible: drawPanels must not gate on saved symptoms
  // pref, and async prefs/import loads must re-force symptoms on.
  assert.match(app, /const feelingVisible = !!lastMerged\.length;/);
  assert.ok(!app.includes('layers.symptoms && lastMerged.length'));
  assert.equal((app.match(/planned: true, symptoms: true/g) || []).length, 3);
  assert.match(css, /canvas\.subplot\{height:210px\}/);
});

test('regression: axis ranges', () => {
  assert.equal(C.altitudeAxisRange([5000, 20000]).min, 0);
  assert.deepEqual(C.spo2AxisRange([90, 97]), { min: 70, max: 100, ticks: [70, 80, 90, 100], label: 'SpO2 % (70–100)' });
  assert.ok(C.spo2AxisRange([62]).min <= 60);
  assert.ok(chartSrc.includes('W - pad.r + 8')); // right scales drawn
});

test('regression: balanced margins; narrow drops right axes except HRV', () => {
  // Wide: right pad no longer dwarfs left (was 92 vs 52).
  assert.deepEqual(
    (({ l, r, narrow, showRightAxis }) => ({ l, r, narrow, showRightAxis }))(C.chartPad(800)),
    { l: 48, r: 48, narrow: false, showRightAxis: true });
  assert.deepEqual(
    (({ l, r, narrow, showRightAxis }) => ({ l, r, narrow, showRightAxis }))(C.chartPad(390)),
    { l: 44, r: 26, narrow: true, showRightAxis: false });
  assert.equal(C.chartPad(C.NARROW_CHART_MAX_WIDTH).narrow, true);
  assert.equal(C.chartPad(C.NARROW_CHART_MAX_WIDTH + 1).narrow, false);
  const wide = drawAll(), narrow = drawAll({ width: 390 });
  const texts = (c, k) => c[k]._ctx.texts;
  // All panels share one pad at each width (day axis stays aligned).
  for (const c of [wide, narrow]) {
    const pads = [c.alt._chartGeom.pad, c.spo2._spo2Geom.pad,
      c.strain._strainGeom.pad, c.feeling._feelingGeom.pad];
    assert.ok(pads.every(p => p.l === pads[0].l && p.r === pads[0].r));
  }
  // Narrow altitude: ft ticks only on left (5), not duplicated right.
  assert.ok(!texts(narrow, 'alt').some(t => /k ft/.test(t.t) && t.x > 390 - 26));
  assert.ok(texts(wide, 'alt').filter(t => /ft|k/.test(t.t)).length >= 8);
  // Narrow strain/feeling: no right scale values/title; left labels remain.
  assert.ok(!texts(narrow, 'strain').some(t => t.t === '● RHR bpm'));
  assert.ok(texts(wide, 'strain').some(t => t.t === '● RHR bpm'));
  assert.ok(texts(narrow, 'feeling').some(t => t.t === 'worst 5'));
  assert.ok(!texts(narrow, 'feeling').some(t => t.x > 390 - 26));
  // HRV right axis kept narrow: title + values right of plot edge.
  assert.ok(texts(narrow, 'spo2').some(t => t.t === 'HRV ms ◆'));
  assert.ok(texts(narrow, 'spo2').some(t => /^\d+$/.test(t.t) && t.x >= 390 - 26 + 8));
});
