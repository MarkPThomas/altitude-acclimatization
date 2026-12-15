// @ts-check
/**
 * @typedef {import('./units.js').UnitSystem} UnitSystem
 * @typedef {{units?: UnitSystem|string}} ChartOpts
 * @typedef {ChartOpts & {showSA?: boolean, showCA?: boolean, showAA?: boolean,
 *   showSpo2?: boolean, showSymptoms?: boolean}} TripChartOpts
 * @typedef {import('./model.js').ModelRow} ModelRow
 * @typedef {import('./trips.js').MergedDay} MergedDay
 * @typedef {import('./store.js').Spo2Entry} Spo2Entry
 * @typedef {import('./checkins.js').Checkin} Checkin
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
// Canvas chart: SA/CA allowance curves (prominent) + sleep altitude vs logged
// points; AA_effective only when opts.showAA.
// Logged altitude = dots on altitude axis; SpO2 = crosses on right axis (70-100%).
/** @param {HTMLCanvasElement} canvas @param {ModelRow[]} modelRows
 *  @param {Spo2Entry[]} entries @param {ChartOpts} [opts]
 *  @returns {void} */
export function drawChart(canvas, modelRows, entries, opts = {}) {
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 320;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = { l: 52, r: 40, t: 14, b: 28 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(modelRows.length, entries.length, 2);
  const alts = [...modelRows.flatMap(r => [r.saFt, r.caFt, r.sleepFt,
                  ...(opts.showAA ? [r.aaEffectiveFt] : [])]),
                ...entries.map(e => e.altitudeFt).filter(v => v != null)];
  let lo = Math.min(0, ...alts), hi = Math.max(10000, ...alts); hi += (hi - lo) * 0.08;
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => pad.t + ih * (1 - (v - lo) / (hi - lo));
  const ySpo2 = v => pad.t + ih * (1 - (v - 70) / 30);
  ctx.font = '11px system-ui'; ctx.strokeStyle = '#8886'; ctx.fillStyle = '#888';
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, yy = y(v);
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.fillText(formatAltitudeAxisFt(v, opts.units), 6, yy + 3);
    ctx.fillText(String(Math.round(70 + 30 * i / 4)) + '%', W - pad.r + 6, yy + 3); }
  const line = (vals, color, dash = [], width = 2, alpha = 1) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
    ctx.setLineDash(dash); ctx.beginPath();
    vals.forEach((v, i) => v == null ? ctx.moveTo(x(i), y(vals[i+1] ?? lo)) : (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
  line(modelRows.map(r => r.sleepFt), '#888', [5, 4]);
  if (opts.showAA) line(modelRows.map(r => r.aaEffectiveFt),
    SERIES_STYLE.aa.color, [], SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha);
  line(modelRows.map(r => r.saFt), SERIES_STYLE.sa.color, [], SERIES_STYLE.sa.width);
  line(modelRows.map(r => r.caFt), SERIES_STYLE.ca.color, [], SERIES_STYLE.ca.width);
  entries.forEach((e, i) => {
    if (e.altitudeFt != null) { ctx.fillStyle = '#e80'; ctx.beginPath();
      ctx.arc(x(i), y(e.altitudeFt), 4, 0, 7); ctx.fill(); }
    if (e.spo2 != null) { ctx.strokeStyle = (e.pi != null && e.pi < 3) ? '#c33' : '#a3c';
      ctx.lineWidth = 2; const cx = x(i), cy = ySpo2(e.spo2);
      ctx.beginPath(); ctx.moveTo(cx-4,cy-4); ctx.lineTo(cx+4,cy+4);
      ctx.moveTo(cx+4,cy-4); ctx.lineTo(cx-4,cy+4); ctx.stroke(); } });
  ctx.fillStyle = '#888'; ctx.fillText('entry / day →', pad.l, H - 8);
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
  const show = { showSA: true, showCA: true, showAA: false, showSpo2: true, showSymptoms: true, ...opts };
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 320;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = { l: 52, r: 58, t: 14, b: 28 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(merged.length, 2);
  const alts = [...merged.flatMap(r => [r.plannedSleepFt, r.plannedMaxFt, r.actualSleepFt, r.actualMaxFt]),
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
  line(merged.map(r => r.plannedMaxFt), '#999', [2, 4]);
  line(merged.map(r => r.plannedSleepFt), '#888', [6, 4]);
  if (show.showAA) {
    line(align(plannedModel, 'aaEffectiveFt'), SERIES_STYLE.aa.color, [4, 3],
      SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha);
    line(align(mergedModel, 'aaEffectiveFt'), SERIES_STYLE.aa.color, [],
      SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha); }
  if (show.showSA) line(align(mergedModel, 'saFt'), SERIES_STYLE.sa.color, [],
    SERIES_STYLE.sa.width);
  if (show.showCA) line(align(mergedModel, 'caFt'), SERIES_STYLE.ca.color, [],
    SERIES_STYLE.ca.width);
  line(merged.map(r => r.actualMaxFt), '#e80', [2, 3]);
  line(merged.map(r => r.actualSleepFt), '#e80');
  merged.forEach((r, i) => { if (r.actualSleepFt != null) { ctx.fillStyle = '#e80';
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
  ctx.fillStyle = '#888';
  ctx.fillText(merged[0]?.date || 'day 1', pad.l, H - 8);
  const lastLabel = merged.at(-1)?.date || `day ${merged.length}`;
  ctx.fillText(lastLabel, W - pad.r - ctx.measureText(lastLabel).width, H - 8);
}
