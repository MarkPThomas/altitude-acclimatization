// @ts-check
/**
 * @typedef {import('./units.js').UnitSystem} UnitSystem
 * @typedef {{units?: UnitSystem|string}} ChartOpts
 * @typedef {ChartOpts & {layers?: Partial<Layers>, showSA?: boolean,
 *   showCA?: boolean, showAA?: boolean, showSpo2?: boolean,
 *   showSymptoms?: boolean, today?: string,
 *   tripOverlay?: {merged: MergedDay[], plannedModel: any[],
 *     warpedModel: any[], name?: string}|null}} TripChartOpts
 * @typedef {{sa: boolean, ca: boolean, sleep: boolean, highpoint: boolean,
 *   planned: boolean, aa: boolean, spo2: boolean, symptoms: boolean}} Layers
 * @typedef {import('./model.js').ModelRow} ModelRow
 * @typedef {import('./trips.js').MergedDay} MergedDay
 * @typedef {import('./store.js').Spo2Entry} Spo2Entry
 * @typedef {import('./checkins.js').Checkin} Checkin
 * @typedef {{index: number, date: string|null, boundaryIndex: number|null,
 *   kind: 'day'|'week'|'today', major: boolean, minorTick: boolean,
 *   label: string|null, step: number}} DayDivide
 */
import { formatAltitudeAxisFt } from './units.js';
/** Emphasis (Mark, Dec 15): SA/CA are the decision curves — thick, default
 *  on. AA_effective is secondary — thin, faded, default off.
 *  SA = altitude you can sleep at; CA = altitude you can climb to. */
export const SERIES_STYLE = {
  sa: { label: 'SA — can sleep at', color: '#1fae6b', width: 3.5, alpha: 1, defaultOn: true },
  ca: { label: 'CA — can climb to', color: '#8b3dff', width: 3.5, alpha: 1, defaultOn: true },
  aa: { label: 'AA effective (secondary)', color: '#5b8db8', width: 1.25, alpha: 0.45, defaultOn: false },
};
/** Shared layer set (Mark, Dec 15): ONE toggle set drives Model-vs-logged
 *  AND Trips, persisted by app.js. SA/CA hero curves default on, AA off. */
export const LAYERS = [
  { key: 'sa', label: 'SA — can sleep at', defaultOn: true },
  { key: 'ca', label: 'CA — can climb to', defaultOn: true },
  { key: 'sleep', label: 'Recorded sleep', defaultOn: true },
  { key: 'highpoint', label: 'Recorded highpoint', defaultOn: true },
  { key: 'planned', label: 'Planned (incl. original SA/CA faint)', defaultOn: true },
  { key: 'aa', label: 'AA effective (secondary)', defaultOn: false },
  { key: 'spo2', label: 'SpO2', defaultOn: true },
  { key: 'symptoms', label: 'Feeling composite', defaultOn: true },
];
/** @param {any} raw @returns {Layers} */
export function normalizeLayers(raw) {
  const out = {};
  for (const l of LAYERS) out[l.key] = typeof raw?.[l.key] === 'boolean' ? raw[l.key] : l.defaultOn;
  return out;
}
/** Layers from opts, honoring legacy showSA/showCA/showAA/showSpo2 flags.
 *  @param {TripChartOpts} [opts] @returns {Layers} */
export function layersFromOpts(opts = {}) {
  const l = normalizeLayers(opts.layers);
  if (opts.showSA != null) l.sa = opts.showSA;
  if (opts.showCA != null) l.ca = opts.showCA;
  if (opts.showAA != null) l.aa = opts.showAA;
  if (opts.showSpo2 != null) l.spo2 = opts.showSpo2;
  if (opts.showSymptoms != null) l.symptoms = opts.showSymptoms;
  return l;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Day divides (Mark, Dec 15 — like the spreadsheet axis): one entry per
 *  day. `boundaryIndex` is where the vertical divide before that day sits,
 *  in point-index coordinates (i - 0.5; null for the first day). Every day
 *  gets a light divide + minor axis tick; Mondays ('week') and today get a
 *  stronger divide + major tick. Date labels adapt to plot width: daily
 *  when zoomed (e.g. past+14 on a wide preview), every 2–3 days mid-range,
 *  weekly/fortnightly Mondays across the whole trip on a phone.
 *  @param {(string|null)[]} dates YYYY-MM-DD per point (null = undated)
 *  @param {{plotWidth?: number, labelWidth?: number, today?: string}} [opts]
 *  @returns {DayDivide[]} */
export function dayDivides(dates, opts = {}) {
  const n = dates.length;
  if (!n) return [];
  const plotWidth = opts.plotWidth ?? 640;
  const maxLabels = Math.max(2, Math.floor(plotWidth / (opts.labelWidth ?? 48)));
  const rawStep = Math.ceil(n / maxLabels);
  const step = [1, 2, 3, 7, 14, 28].find(s => s >= rawStep) ?? 28;
  const parsed = dates.map(d => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
    if (!m) return null;
    const [, y, mo, da] = m.map(Number);
    return { month: mo - 1, day: da,
      weekday: new Date(Date.UTC(y, mo - 1, da)).getUTCDay() };
  });
  const isWeek = parsed.map((p, i) => p ? p.weekday === 1 : (i > 0 && i % 7 === 0));
  const firstWeek = isWeek.indexOf(true);
  let mondayOrdinal = -1;
  return dates.map((date, i) => {
    const p = parsed[i];
    if (isWeek[i]) mondayOrdinal++;
    const isToday = !!date && !!opts.today && date === opts.today;
    let labeled;
    if (step >= 7) {
      labeled = (isWeek[i] && mondayOrdinal % (step / 7) === 0)
        || (i === 0 && (firstWeek < 0 || firstWeek >= step * 0.7));
    } else {
      labeled = i % step === 0;
    }
    const label = !labeled ? null
      : !p ? `Day ${i + 1}`
      : (step === 1 && i > 0 && p.day !== 1) ? String(p.day)
      : `${MONTHS[p.month]} ${p.day}`;
    return { index: i, date: date ?? null,
      boundaryIndex: i === 0 ? null : i - 0.5,
      kind: isToday ? 'today' : isWeek[i] ? 'week' : 'day',
      major: labeled || isWeek[i] || isToday,
      minorTick: true, label, step };
  });
}

const localToday = () => { const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    + `-${String(d.getDate()).padStart(2, '0')}`; };

/** Draw vertical day divides + axis ticks/labels under the series.
 *  @param {CanvasRenderingContext2D} ctx @param {(string|null)[]} dates
 *  @param {(i: number) => number} x @param {{l: number, t: number}} pad
 *  @param {number} iw @param {number} ih
 *  @param {{today?: string}} [opts] @returns {void} */
function drawDayDivides(ctx, dates, x, pad, iw, ih, opts = {}) {
  const divides = dayDivides(dates, { plotWidth: iw, today: opts.today || localToday() });
  const baseY = pad.t + ih;
  ctx.font = '11px system-ui';
  for (const d of divides) {
    if (d.boundaryIndex != null) {
      ctx.strokeStyle = d.kind === 'today' ? '#e80' : '#888';
      ctx.globalAlpha = d.kind === 'today' ? 0.65 : d.kind === 'week' ? 0.45 : 0.16;
      ctx.lineWidth = d.kind === 'day' ? 1 : 1.5;
      ctx.beginPath(); ctx.moveTo(x(d.boundaryIndex), pad.t);
      ctx.lineTo(x(d.boundaryIndex), baseY); ctx.stroke();
    }
    // Axis tick at the day point: minor every day, major at label/week/today.
    ctx.strokeStyle = '#888'; ctx.globalAlpha = d.major ? 0.9 : 0.5;
    ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(x(d.index), baseY);
    ctx.lineTo(x(d.index), baseY + (d.major ? 8 : 4)); ctx.stroke();
    if (d.label) {
      ctx.globalAlpha = 1; ctx.fillStyle = '#888';
      const tw = ctx.measureText(d.label).width;
      const lx = Math.min(Math.max(x(d.index) - tw / 2, pad.l), pad.l + iw - tw);
      ctx.fillText(d.label, lx, baseY + 22);
    }
  }
  ctx.globalAlpha = 0.6; ctx.strokeStyle = '#888'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad.l, baseY); ctx.lineTo(pad.l + iw, baseY); ctx.stroke();
  ctx.globalAlpha = 1;
}

// Canvas chart: SA/CA allowance curves (prominent) + sleep altitude vs logged
// points; AA_effective only when opts.showAA.
// Logged altitude = dots on altitude axis; SpO2 = crosses on right axis (70-100%).
/** @param {HTMLCanvasElement} canvas @param {ModelRow[]} modelRows
 *  @param {Spo2Entry[]} entries @param {TripChartOpts} [opts]
 *  @returns {void} */
export function drawChart(canvas, modelRows, entries, opts = {}) {
  const layers = layersFromOpts(opts);
  const overlay = opts.tripOverlay?.merged?.length ? opts.tripOverlay : null;
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 320;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = { l: 52, r: 40, t: 14, b: 36 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const merged = overlay?.merged || [];
  const n = Math.max(overlay ? merged.length : modelRows.length,
    overlay ? 0 : entries.length, 2);
  const align = (model, field) => { const byDate = new Map((model || [])
      .filter(r => r.date).map(r => [r.date, r[field]]));
    return merged.map((r, i) => (r.date && byDate.has(r.date)) ? byDate.get(r.date)
      : (model?.[i]?.[field] ?? null)); };
  const alts = overlay
    ? [...merged.flatMap(r => [layers.sleep ? r.actualSleepFt : null,
        layers.highpoint ? r.actualMaxFt : null,
        layers.planned ? r.plannedSleepFt : null,
        layers.planned ? r.plannedMaxFt : null]),
      ...(layers.sa ? align(overlay.warpedModel, 'saFt') : []),
      ...(layers.ca ? align(overlay.warpedModel, 'caFt') : []),
      ...(layers.aa ? align(overlay.warpedModel, 'aaEffectiveFt') : [])]
    : [...modelRows.flatMap(r => [layers.sa ? r.saFt : null,
        layers.ca ? r.caFt : null, layers.planned ? r.sleepFt : null,
        layers.aa ? r.aaEffectiveFt : null]),
      ...entries.map(e => layers.highpoint ? e.altitudeFt : null)];
  const vals = alts.filter(v => v != null);
  let lo = Math.min(0, ...vals), hi = Math.max(10000, ...vals); hi += (hi - lo) * 0.08;
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => pad.t + ih * (1 - (v - lo) / (hi - lo));
  const ySpo2 = v => pad.t + ih * (1 - (v - 70) / 30);
  ctx.font = '11px system-ui'; ctx.strokeStyle = '#8886'; ctx.fillStyle = '#888';
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, yy = y(v);
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.fillText(formatAltitudeAxisFt(v, opts.units), 6, yy + 3);
    if (layers.spo2) ctx.fillText(String(Math.round(70 + 30 * i / 4)) + '%', W - pad.r + 6, yy + 3); }
  drawDayDivides(ctx, overlay ? merged.map(r => r.date ?? null)
    : Array.from({ length: n }, () => null), x, pad, iw, ih, opts);
  const line = (vals2, color, dash = [], width = 2, alpha = 1) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
    ctx.setLineDash(dash); ctx.beginPath(); let started = false;
    vals2.forEach((v, i) => { if (v == null) { started = false; return; }
      started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
  if (overlay) {
    // Selected trip against the model: original planned SA/CA faint dashed,
    // actual-warped SA/CA thick — actuals replacing plan warp the curve.
    if (layers.planned) {
      line(merged.map(r => r.plannedMaxFt), '#999', [2, 4]);
      line(merged.map(r => r.plannedSleepFt), '#888', [6, 4]);
      if (layers.sa) line(align(overlay.plannedModel, 'saFt'),
        SERIES_STYLE.sa.color, [5, 4], 1.5, 0.35);
      if (layers.ca) line(align(overlay.plannedModel, 'caFt'),
        SERIES_STYLE.ca.color, [5, 4], 1.5, 0.35);
    }
    if (layers.aa) line(align(overlay.warpedModel, 'aaEffectiveFt'),
      SERIES_STYLE.aa.color, [], SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha);
    if (layers.sa) line(align(overlay.warpedModel, 'saFt'),
      SERIES_STYLE.sa.color, [], SERIES_STYLE.sa.width);
    if (layers.ca) line(align(overlay.warpedModel, 'caFt'),
      SERIES_STYLE.ca.color, [], SERIES_STYLE.ca.width);
    if (layers.highpoint) line(merged.map(r => r.actualMaxFt), '#e80', [2, 3]);
    if (layers.sleep) { line(merged.map(r => r.actualSleepFt), '#e80');
      merged.forEach((r, i) => { if (r.actualSleepFt != null) {
        ctx.fillStyle = '#e80'; ctx.beginPath();
        ctx.arc(x(i), y(r.actualSleepFt), 3.5, 0, 7); ctx.fill(); } }); }
    const dateIndex = new Map(merged.map((r, i) => [r.date, i]));
    if (layers.spo2) for (const e of entries) {
      const d = String(e.timestamp || e.datetimeLabel || '').slice(0, 10);
      if (!dateIndex.has(d) || e.spo2 == null) continue;
      ctx.strokeStyle = (e.pi != null && e.pi < 3) ? '#c33' : '#a3c';
      ctx.lineWidth = 2; const cx = x(dateIndex.get(d)), cy = ySpo2(e.spo2);
      ctx.beginPath(); ctx.moveTo(cx-4,cy-4); ctx.lineTo(cx+4,cy+4);
      ctx.moveTo(cx+4,cy-4); ctx.lineTo(cx-4,cy+4); ctx.stroke(); }
    return;
  }
  if (layers.planned) line(modelRows.map(r => r.sleepFt), '#888', [5, 4]);
  if (layers.aa) line(modelRows.map(r => r.aaEffectiveFt),
    SERIES_STYLE.aa.color, [], SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha);
  if (layers.sa) line(modelRows.map(r => r.saFt), SERIES_STYLE.sa.color, [], SERIES_STYLE.sa.width);
  if (layers.ca) line(modelRows.map(r => r.caFt), SERIES_STYLE.ca.color, [], SERIES_STYLE.ca.width);
  entries.forEach((e, i) => {
    if (layers.highpoint && e.altitudeFt != null) { ctx.fillStyle = '#e80';
      ctx.beginPath(); ctx.arc(x(i), y(e.altitudeFt), 4, 0, 7); ctx.fill(); }
    if (layers.spo2 && e.spo2 != null) {
      ctx.strokeStyle = (e.pi != null && e.pi < 3) ? '#c33' : '#a3c';
      ctx.lineWidth = 2; const cx = x(i), cy = ySpo2(e.spo2);
      ctx.beginPath(); ctx.moveTo(cx-4,cy-4); ctx.lineTo(cx+4,cy+4);
      ctx.moveTo(cx+4,cy-4); ctx.lineTo(cx-4,cy+4); ctx.stroke(); } });
}

/** Planned vs actual overlay: SA (can sleep at) + CA (can climb to) from the
 *  actual-merged model, thick and default on — the decision curves. Planned
 *  sleep (grey dashed) + planned max (grey dotted), actual sleep/max (orange).
 *  AA_effective (planned + merged) thin/faded, default off (opts.showAA).
 *  SpO2 crosses on right axis (70–100%) at their
 *  day index, and feeling-check-in composite diamonds (red, 1 = best at bottom,
 *  5 = worst at top, offset within the day: morning left, midday centre,
 *  evening right). opts toggles: {showSA, showCA default on; showAA default
 *  off; showSpo2, showSymptoms default on}. */
/** @param {HTMLCanvasElement} canvas @param {MergedDay[]} merged
 *  @param {Array<ModelRow & {date?: string|null}>} plannedModel
 *  @param {Array<ModelRow & {date?: string|null}>} mergedModel
 *  @param {Spo2Entry[]} [entries] @param {Checkin[]} [checkins]
 *  @param {TripChartOpts} [opts] @returns {void} */
export function drawTripChart(canvas, merged, plannedModel, mergedModel, entries = [],
                              checkins = [], opts = {}) {
  const layers = layersFromOpts(opts);
  const show = { showSA: layers.sa, showCA: layers.ca, showAA: layers.aa, showSpo2: layers.spo2, showSymptoms: layers.symptoms };
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 320;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = { l: 52, r: 58, t: 14, b: 36 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(merged.length, 2);
  const alts = [...merged.flatMap(r => [layers.planned ? r.plannedSleepFt : null,
      layers.planned ? r.plannedMaxFt : null, layers.sleep ? r.actualSleepFt : null,
      layers.highpoint ? r.actualMaxFt : null]),
    ...(show.showSA ? mergedModel.map(r => r.saFt) : []),
    ...(show.showCA ? mergedModel.map(r => r.caFt) : []),
    ...(show.showAA ? [...plannedModel.map(r => r.aaEffectiveFt),
      ...mergedModel.map(r => r.aaEffectiveFt)] : [])]
    .filter(v => v != null);
  let lo = Math.min(0, ...alts), hi = Math.max(10000, ...alts); hi += (hi - lo) * 0.08;
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => pad.t + ih * (1 - (v - lo) / (hi - lo));
  const ySpo2 = v => pad.t + ih * (1 - (v - 70) / 30);
  const ySymptom = v => pad.t + ih * (1 - (v - 1) / 4); // composite 1 bottom … 5 top
  ctx.font = '11px system-ui'; ctx.strokeStyle = '#8886'; ctx.fillStyle = '#888';
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, yy = y(v);
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.fillText(formatAltitudeAxisFt(v, opts.units), 6, yy + 3);
    if (show.showSpo2) { ctx.fillStyle = '#2a7';
      ctx.fillText(String(Math.round(70 + 30 * i / 4)) + '%', W - pad.r + 6, yy + 3); }
    if (show.showSymptoms) { ctx.fillStyle = '#c33';
      ctx.fillText(String(1 + i), W - pad.r + 38, yy + 3); }
    ctx.fillStyle = '#888'; }
  drawDayDivides(ctx, merged.map(r => r.date ?? null), x, pad, iw, ih, opts);
  const line = (vals, color, dash = [], width = 2, alpha = 1) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
    ctx.setLineDash(dash); ctx.beginPath(); let started = false;
    vals.forEach((v, i) => { if (v == null) { started = false; return; }
      started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
  // model rows align to merged indexes when every day has sleepFt (seeded trips do);
  // map by date when available to stay honest if a day is missing sleep.
  const align = (model, field) => { const byDate = new Map(model.filter(r => r.date).map(r => [r.date, r[field]]));
    return merged.map((r, i) => (r.date && byDate.has(r.date)) ? byDate.get(r.date)
      : (model[i]?.[field] ?? null)); };
  if (layers.planned) {
    line(merged.map(r => r.plannedMaxFt), '#999', [2, 4]);
    line(merged.map(r => r.plannedSleepFt), '#888', [6, 4]);
    // Original planned SA/CA faint dashed behind the actual-warped curves.
    if (show.showSA) line(align(plannedModel, 'saFt'), SERIES_STYLE.sa.color, [5, 4], 1.5, 0.35);
    if (show.showCA) line(align(plannedModel, 'caFt'), SERIES_STYLE.ca.color, [5, 4], 1.5, 0.35);
  }
  if (show.showAA) {
    line(align(plannedModel, 'aaEffectiveFt'), SERIES_STYLE.aa.color, [4, 3],
      SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha);
    line(align(mergedModel, 'aaEffectiveFt'), SERIES_STYLE.aa.color, [],
      SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha); }
  if (show.showSA) line(align(mergedModel, 'saFt'), SERIES_STYLE.sa.color, [],
    SERIES_STYLE.sa.width);
  if (show.showCA) line(align(mergedModel, 'caFt'), SERIES_STYLE.ca.color, [],
    SERIES_STYLE.ca.width);
  if (layers.highpoint) line(merged.map(r => r.actualMaxFt), '#e80', [2, 3]);
  if (layers.sleep) line(merged.map(r => r.actualSleepFt), '#e80');
  merged.forEach((r, i) => { if (layers.sleep && r.actualSleepFt != null) { ctx.fillStyle = '#e80';
    ctx.beginPath(); ctx.arc(x(i), y(r.actualSleepFt), 3.5, 0, 7); ctx.fill(); } });
  const dateIndex = new Map(merged.map((r, i) => [r.date, i]));
  if (show.showSpo2) for (const e of entries) {
    const d = String(e.timestamp || e.datetimeLabel || '').slice(0, 10);
    if (!dateIndex.has(d) || e.spo2 == null) continue;
    ctx.strokeStyle = (e.pi != null && e.pi < 3) ? '#c33' : '#2a7'; ctx.lineWidth = 2;
    const cx = x(dateIndex.get(d)), cy = ySpo2(e.spo2);
    ctx.beginPath(); ctx.moveTo(cx - 4, cy - 4); ctx.lineTo(cx + 4, cy + 4);
    ctx.moveTo(cx + 4, cy - 4); ctx.lineTo(cx - 4, cy + 4); ctx.stroke(); }
  if (show.showSymptoms) {
    const offset = { morning: -0.22, midday: 0, evening: 0.22 };
    const pts = checkins.filter(c => dateIndex.has(c.date) && c.composite != null)
      .sort((a, b) => String(a.date).localeCompare(String(b.date))
        || (offset[a.context] ?? 0) - (offset[b.context] ?? 0))
      .map(c => [x(dateIndex.get(c.date) + (offset[c.context] ?? 0)), ySymptom(c.composite)]);
    ctx.strokeStyle = '#c338'; ctx.lineWidth = 1.5; ctx.beginPath();
    pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.stroke();
    ctx.fillStyle = '#c33';
    for (const [px, py] of pts) { ctx.beginPath();
      ctx.moveTo(px, py - 5); ctx.lineTo(px + 5, py); ctx.lineTo(px, py + 5);
      ctx.lineTo(px - 5, py); ctx.closePath(); ctx.fill(); } }
}
