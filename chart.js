// @ts-check
/**
 * @typedef {import('./units.js').UnitSystem} UnitSystem
 * @typedef {{units?: UnitSystem|string}} ChartOpts
 * @typedef {ChartOpts & {showAA?: boolean, showSpo2?: boolean,
 *   showSymptoms?: boolean}} TripChartOpts
 * @typedef {import('./model.js').ModelRow} ModelRow
 * @typedef {import('./trips.js').MergedDay} MergedDay
 * @typedef {import('./store.js').Spo2Entry} Spo2Entry
 * @typedef {import('./checkins.js').Checkin} Checkin
 */
import { formatAltitudeAxisFt } from './units.js';
// Canvas chart: model curves (AA_effective, SA, sleep altitude) vs logged points.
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
  const alts = [...modelRows.flatMap(r => [r.aaEffectiveFt, r.saFt, r.sleepFt]),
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
  const line = (vals, color, dash = []) => { ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.setLineDash(dash); ctx.beginPath();
    vals.forEach((v, i) => v == null ? ctx.moveTo(x(i), y(vals[i+1] ?? lo)) : (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
    ctx.stroke(); ctx.setLineDash([]); };
  line(modelRows.map(r => r.sleepFt), '#888', [5, 4]);
  line(modelRows.map(r => r.saFt), '#2a7');
  line(modelRows.map(r => r.aaEffectiveFt), '#27c');
  entries.forEach((e, i) => {
    if (e.altitudeFt != null) { ctx.fillStyle = '#e80'; ctx.beginPath();
      ctx.arc(x(i), y(e.altitudeFt), 4, 0, 7); ctx.fill(); }
    if (e.spo2 != null) { ctx.strokeStyle = (e.pi != null && e.pi < 3) ? '#c33' : '#a3c';
      ctx.lineWidth = 2; const cx = x(i), cy = ySpo2(e.spo2);
      ctx.beginPath(); ctx.moveTo(cx-4,cy-4); ctx.lineTo(cx+4,cy+4);
      ctx.moveTo(cx+4,cy-4); ctx.lineTo(cx-4,cy+4); ctx.stroke(); } });
  ctx.fillStyle = '#888'; ctx.fillText('entry / day →', pad.l, H - 8);
}

/** Planned vs actual overlay: planned sleep (grey dashed) + planned max (grey dotted),
 *  actual sleep/max (orange), AA_effective on planned series (blue) and on
 *  actual-merged series (purple), SpO2 crosses on right axis (70–100%) at their
 *  day index, and feeling-check-in composite diamonds (red, 1 = best at bottom,
 *  5 = worst at top, offset within the day: morning left, midday centre,
 *  evening right). opts toggles: {showAA, showSpo2, showSymptoms} (default all). */
/** @param {HTMLCanvasElement} canvas @param {MergedDay[]} merged
 *  @param {Array<ModelRow & {date?: string|null}>} plannedModel
 *  @param {Array<ModelRow & {date?: string|null}>} mergedModel
 *  @param {Spo2Entry[]} [entries] @param {Checkin[]} [checkins]
 *  @param {TripChartOpts} [opts] @returns {void} */
export function drawTripChart(canvas, merged, plannedModel, mergedModel, entries = [],
                              checkins = [], opts = {}) {
  const show = { showAA: true, showSpo2: true, showSymptoms: true, ...opts };
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 320;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = { l: 52, r: 58, t: 14, b: 28 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(merged.length, 2);
  const alts = [...merged.flatMap(r => [r.plannedSleepFt, r.plannedMaxFt, r.actualSleepFt, r.actualMaxFt]),
    ...plannedModel.map(r => r.aaEffectiveFt), ...mergedModel.map(r => r.aaEffectiveFt)]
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
  const line = (vals, color, dash = []) => { ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.setLineDash(dash); ctx.beginPath(); let started = false;
    vals.forEach((v, i) => { if (v == null) { started = false; return; }
      started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
    ctx.stroke(); ctx.setLineDash([]); };
  // model rows align to merged indexes when every day has sleepFt (seeded trips do);
  // map by date when available to stay honest if a day is missing sleep.
  const align = model => { const byDate = new Map(model.filter(r => r.date).map(r => [r.date, r.aaEffectiveFt]));
    return merged.map((r, i) => (r.date && byDate.has(r.date)) ? byDate.get(r.date)
      : (model[i]?.aaEffectiveFt ?? null)); };
  line(merged.map(r => r.plannedMaxFt), '#999', [2, 4]);
  line(merged.map(r => r.plannedSleepFt), '#888', [6, 4]);
  line(align(plannedModel), '#27c');
  if (show.showAA) line(align(mergedModel), '#a3c');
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
