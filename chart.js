// @ts-check
/**
 * @typedef {import('./units.js').UnitSystem} UnitSystem
 * @typedef {{units?: UnitSystem|string}} ChartOpts
 * @typedef {ChartOpts & {layers?: Partial<Layers>, showSA?: boolean,
 *   showCA?: boolean, showAA?: boolean, showSpo2?: boolean,
 *   showSymptoms?: boolean, today?: string,
 *   checkins?: Checkin[], entries?: Spo2Entry[], selectedIndex?: number|null,
 *   tripOverlay?: {merged: MergedDay[], plannedModel: any[],
 *     warpedModel: any[], name?: string}|null}} TripChartOpts
 * @typedef {'recorded'|'planned'|'assumed'} NodeKind
 * @typedef {{index: number, date: string|null, series: 'sleep'|'highpoint',
 *   kind: NodeKind, valueFt: number, plannedFt: number|null,
 *   actualFt: number|null, source: string|null, label: string,
 *   primary: boolean, x?: number, y?: number}} DayNode
 * @typedef {{sa: boolean, ca: boolean, sleep: boolean, highpoint: boolean,
 *   planned: boolean, aa: boolean, spo2Morning: boolean, spo2Midday: boolean,
 *   spo2Evening: boolean, symptoms: boolean, watch: boolean}} Layers
 * @typedef {import('./model.js').ModelRow} ModelRow
 * @typedef {import('./trips.js').MergedDay} MergedDay
 * @typedef {import('./store.js').Spo2Entry} Spo2Entry
 * @typedef {import('./checkins.js').Checkin} Checkin
 * @typedef {{index: number, date: string|null, boundaryIndex: number,
 *   lineIndex: number, tickIndex: number,
 *   kind: 'day'|'week'|'today', major: boolean, minorTick: boolean,
 *   label: string|null, step: number}} DayDivide
 */
import { formatAltitudeAxisFt, formatAltitudeFt } from './units.js';
/** Responsive pads (Mark, Dec 17): ONE pad for every stacked panel so the
 *  day axis stays aligned. Horizontal space is precious (Mark, Dec 17):
 *  wide left/right 48/48 (axis labels ~36px + gap); narrow (canvas <= 640)
 *  44/26 — right-side axes dropped except HRV small numbers (8px gap +
 *  ~14px digits + 4px edge). */
/** Canvas palette follows system theme (Mark, Dec 28), matching the
 *  CSS variables in styles.css. Series colors work on both. */
export function chartTheme() {
  const dark = typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-color-scheme: dark)').matches;
  return dark
    ? { dark, fg: '#e8ecef', mut: '#9aa7b1', bg: '#101418', card: '#1a2129', axis: '#9aa7b1' }
    : { dark, fg: '#17202a', mut: '#4d5d6b', bg: '#f6f8fa', card: '#ffffff', axis: '#4d5d6b' };
}
export const NARROW_CHART_MAX_WIDTH = 640;
export function chartPad(W, opts = {}) {
  const narrow = W <= NARROW_CHART_MAX_WIDTH;
  return { l: narrow ? 44 : 48, r: narrow ? 26 : 48, t: opts.t ?? 26,
    b: opts.showDateAxis === false ? 16 : 54, narrow, showRightAxis: !narrow };
}
/** Responsive canvas text (Mark, Dec 17): axis/date labels scale with
 *  canvas width like the CSS root size — 10px on phone-width canvases,
 *  11px at laptop width, linear between. Set once per draw entry point;
 *  internal label code reads it via chartFont(). */
export function chartFontSize(W) {
  if (!Number.isFinite(W) || W >= NARROW_CHART_MAX_WIDTH) return 11;
  if (W <= 430) return 10;
  return Math.round((10 + (W - 430) / (NARROW_CHART_MAX_WIDTH - 430)) * 10) / 10;
}
let chartFontPx = 11;
function setChartFontSize(W) { chartFontPx = chartFontSize(W); }
function chartFont(bold = false) {
  return `${bold ? 'bold ' : ''}${chartFontPx}px system-ui`;
}
/** Emphasis (Mark, Dec 15): SA/CA are the decision curves — thick, default
 *  on. AA_effective thin/faded, visible by default.
 *  SA = altitude you can sleep at; CA = altitude you can climb to. */
export const SERIES_STYLE = {
  sa: { label: 'SA — sleeping allowance (can sleep at)', color: '#1fae6b', width: 3.5, alpha: 1, defaultOn: true },
  ca: { label: 'CA — climbing allowance (can climb to)', color: '#8b3dff', width: 3.5, alpha: 1, defaultOn: true },
  aa: { label: 'AA — acclimatization altitude (effective)', color: '#5b8db8', width: 2.5, alpha: 0.75, defaultOn: true },
};
/** Shared layer set (Mark, Dec 15): ONE toggle set drives Model-vs-logged
 *  AND Trips, persisted by app.js. SA/CA hero curves; AA thin/faded, on by default. */
export const LAYERS = [
  { key: 'sa', label: 'SA — sleeping allowance (can sleep at)', defaultOn: true },
  { key: 'ca', label: 'CA — climbing allowance (can climb to)', defaultOn: true },
  { key: 'sleep', label: 'Recorded sleep', defaultOn: true },
  { key: 'highpoint', label: 'Recorded highpoint', defaultOn: true },
  { key: 'planned', label: 'Planned (incl. original SA/CA faint)', defaultOn: true },
  { key: 'aa', label: 'AA — acclimatization altitude (effective)', defaultOn: true },
  { key: 'spo2Morning', label: 'SpO2 morning', defaultOn: true },
  { key: 'spo2Midday', label: 'SpO2 midday', defaultOn: true },
  { key: 'spo2Evening', label: 'SpO2 evening', defaultOn: true },
  { key: 'symptoms', label: 'Feeling composite', defaultOn: true },
  { key: 'watch', label: 'HRV + resting-HR strain', defaultOn: true },
];
/** Legend swatches (Mark, Dec 15): each checkbox legend carries a sample
 *  of its line — color, thickness, dash pattern, opacity, node marker —
 *  matching what the chart actually draws. */
export const LAYER_SWATCHES = {
  sa: { color: '#1fae6b', width: 3.5, dash: [], alpha: 1, marker: null },
  ca: { color: '#8b3dff', width: 3.5, dash: [], alpha: 1, marker: null },
  sleep: { color: '#1fae6b', width: 2.25, dash: [7, 4], alpha: 0.9, marker: 'circle-filled' },
  highpoint: { color: '#e80', width: 2.5, dash: [0.1, 5], alpha: 0.9, marker: 'triangle-filled' },
  planned: { color: '#888', width: 2, dash: [6, 4], alpha: 0.9, marker: 'circle-hollow' },
  aa: { color: '#5b8db8', width: 2.5, dash: [], alpha: 0.75, marker: null },
  spo2Morning: { color: '#34d399', width: 2, dash: [], alpha: 1, marker: 'circle-filled' },
  spo2Midday: { color: '#38bdf8', width: 2, dash: [], alpha: 1, marker: 'circle-filled' },
  spo2Evening: { color: '#a78bfa', width: 2, dash: [], alpha: 1, marker: 'circle-filled' },
  symptoms: { color: '#ff6b6b', width: 2, dash: [], alpha: 0.8, marker: 'area' },
  watch: { color: '#4ade80', width: 2, dash: [], alpha: 1, marker: 'diamond-filled' },
};
/** Altitude axis range (Mark, Dec 15): min is ALWAYS 0 unless negative
 *  data is given (rare, below sea level), then extend below to a round
 *  1,000 ft under the data. Max pads ~8% and rounds up to 1,000 ft.
 *  @param {(number|null|undefined)[]} values @returns {{min: number, max: number}} */
export function altitudeAxisRange(values) {
  const vals = (values || []).filter(v => v != null && Number.isFinite(v));
  const loData = vals.length ? Math.min(...vals) : 0;
  const hiData = Math.max(10000, ...(vals.length ? vals : [0]));
  const pad = Math.max(500, (hiData - Math.min(0, loData)) * 0.08);
  const min = loData < 0 ? Math.floor((loData - pad) / 1000) * 1000 : 0;
  const max = Math.ceil((hiData + pad) / 1000) * 1000;
  return { min, max };
}
/** SpO2 axis range (Mark, Dec 15): max 100 (obvious ceiling); min 70 —
 *  ~severe-desaturation territory at extreme altitude, and it scales the
 *  usual 81–97% readings across the panel instead of crushing them at
 *  the top of a 0–100 axis. Data below 70 extends the floor to
 *  (dataMin - 5) rounded down to the nearest 5. Ticks: floor, then
 *  every 10 up to 100.
 *  @param {(number|null|undefined)[]} values
 *  @returns {{min: number, max: number, ticks: number[], label: string}} */
export function spo2AxisRange(values) {
  const vals = (values || []).filter(v => v != null && Number.isFinite(v));
  const loData = vals.length ? Math.min(...vals) : 100;
  const min = loData >= 70 ? 70
    : Math.max(0, Math.floor((loData - 5) / 5) * 5);
  const ticks = [min];
  for (let v = Math.ceil((min + 1) / 10) * 10; v < 100; v += 10) ticks.push(v);
  ticks.push(100);
  return { min, max: 100, ticks, label: `SpO2 % (${min}–100)` };
}
/** @param {any} raw @returns {Layers} */
export function normalizeLayers(raw) {
  const out = {};
  for (const l of LAYERS) out[l.key] = typeof raw?.[l.key] === 'boolean' ? raw[l.key] : l.defaultOn;
  // Legacy single SpO2 toggle (pre-v130 saved prefs) seeds all three
  // time-of-day layers unless a per-series pref already exists.
  if (typeof raw?.spo2 === 'boolean')
    for (const k of SPO2_LAYER_KEYS)
      if (typeof raw[k] !== 'boolean') out[k] = raw.spo2;
  return out;
}
/** SpO2 time-of-day layer keys (Mark, Jan 2): morning/midday/evening
 *  recordings toggle separately — all three daily series crowded the
 *  panel. Keys map 1:1 to SPO2_SERIES keys below. */
export const SPO2_LAYER_KEYS = ['spo2Morning', 'spo2Midday', 'spo2Evening'];
export const spo2LayerKey = seriesKey =>
  'spo2' + seriesKey[0].toUpperCase() + seriesKey.slice(1);
/** Points whose time-of-day layer is on (all on when layers omitted). */
export function visibleSpo2Points(points, layers) {
  if (!layers) return points || [];
  const l = normalizeLayers(layers);
  return (points || []).filter(p => l[spo2LayerKey(p.series)]);
}
export const spo2LayerAnyOn = layers =>
  SPO2_LAYER_KEYS.some(k => normalizeLayers(layers)[k]);
/** Layers from opts, honoring legacy showSA/showCA/showAA/showSpo2 flags.
 *  @param {TripChartOpts} [opts] @returns {Layers} */
export function layersFromOpts(opts = {}) {
  const l = normalizeLayers(opts.layers);
  if (opts.showSA != null) l.sa = opts.showSA;
  if (opts.showCA != null) l.ca = opts.showCA;
  if (opts.showAA != null) l.aa = opts.showAA;
  if (opts.showSpo2 != null) for (const k of SPO2_LAYER_KEYS) l[k] = opts.showSpo2;
  if (opts.showSymptoms != null) l.symptoms = opts.showSymptoms;
  return l;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Day divides (Mark, Dec 15 — like the spreadsheet axis): one entry per
 *  day. Vertical line and axis tick BOTH sit at the day center
 *  (lineIndex === tickIndex === index, Mark Dec 15 — they must line up
 *  exactly; boundaryIndex kept as an alias of lineIndex). Every day
 *  gets a light divide + minor axis tick. ONE major set (Mark, Dec 17):
 *  major gridline = major tick = date label, all keyed to `major` below.
 *  (Before, strong gridlines followed Mondays every 7 days while major
 *  ticks/labels followed the 2–3-day label step, so they misaligned.)
 *  Today keeps its separate orange line/pill (drawTodayLine).
 *  Date labels adapt to plot width: daily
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
      boundaryIndex: i, lineIndex: i, tickIndex: i,
      kind: isToday ? 'today' : isWeek[i] ? 'week' : 'day',
      major: labeled, // gridline + tick + label share this one set
      minorTick: true, label, step };
  });
}

/** Local (not UTC) today YYYY-MM-DD — Dec 15 02:13 MST must not read
 *  12-16 (Mark, Dec 15). Exported for tests. @param {Date} [now] */
export const localToday = (now = new Date()) => { const d = now;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    + `-${String(d.getDate()).padStart(2, '0')}`; };

/** Day nodes (Mark, Dec 15): query days ON the chart, not in a list.
 *  Daily sleep (circle) + highpoint (triangle) get a node per day;
 *  the three derived curves (SA/CA/AA) stay smooth with NO nodes.
 *  Node fill = provenance: filled = recorded, hollow = planned,
 *  half-filled = assumed (seed-assumed/estimate, or a past day with no
 *  actual where the plan stands in). Hover/tap a node -> day detail;
 *  click pins it (app.js). */
export const NODE_STYLE = {
  sleep: { label: 'Sleep', color: '#1fae6b', shape: 'circle' },
  highpoint: { label: 'Highpoint', color: '#e80', shape: 'triangle' },
};
export const DERIVED_SERIES = ['sa', 'ca', 'aa']; // smooth, never nodes
/** Current-trip formatting (Mark, Dec 15): past = heavier full color,
 *  future = lighter + grayscale-ish; planned nodes stroke, no fill. */
export const PAST_FUTURE_STYLE = {
  pastWidthScale: 1.35, futureWidthScale: 0.85, futureAlpha: 0.8,
  futureGrayMix: 0.35, plannedNodeFill: null, todayLineColor: '#e80',
};
/** Future sleep/highpoint (Mark, Dec 17): thicker, real color (not gray),
 *  sleep dashed / highpoint dotted, light fill below each curve. */
export const FUTURE_LINE_STYLE = {
  sleep: { dash: [7, 4], width: 2.25, alpha: 0.9, fillAlpha: 0.10 },
  highpoint: { dash: [0.1, 5], width: 2.5, alpha: 0.9, fillAlpha: 0.07, lineCap: 'round' },
};
/** Trip Viewer (Mark, Dec 17): planned/completed trips are not
 *  past-vs-future — every line full size, solid, full color, no
 *  dashed/dotted future styling. Same light fill below the sleep /
 *  highpoint curves as Current Trip (Mark, Dec 17). */
export const VIEWER_LINE_STYLE = {
  sleep: { dash: [], width: 2.25, alpha: 1, fillAlpha: 0.10 },
  highpoint: { dash: [], width: 2.5, alpha: 1, fillAlpha: 0.07 },
};
/** Blend a #rgb/#rrggbb color toward gray (future, grayscale-ish). */
export function grayish(color, mix = PAST_FUTURE_STYLE.futureGrayMix) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color || '');
  if (!m) return color;
  let h = m[1]; if (h.length === 3) h = [...h].map(c => c + c).join('');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  const mixc = v => Math.round(v + (gray - v) * mix);
  return '#' + [r, g, b].map(v => mixc(v).toString(16).padStart(2, '0')).join('');
}
/** Display window (Mark, Dec 15): graph starts at trip start (Dec 11
 *  travel day), not Dec 1. Pre-trip home baseline stays in the model
 *  computation as prior state; only the DISPLAY is windowed (no UI
 *  toggle — baseline is internal only). Trip start = first planned day, else first
 *  dated day. Returns {startIndex, merged} — models align by date, so
 *  slicing merged keeps SA/CA values (incl. baseline state) intact. */
/** Smart trim for prior-trip DISPLAY (Mark, Dec 15): workbook prior tabs
 *  carry funny extra days at both ends — sea-level/zero placeholder days
 *  and long repeated identical home-base tails (e.g. 5,348/5,348 x11).
 *  Model computation still runs the FULL series (prior state internal);
 *  only display starts at the first meaningful altitude/travel day and
 *  ends at the last meaningful day. Meaningful = sleep or max > 300 ft.
 *  Leading run of >=3 identical sleep==max days keeps one.
 *  Trailing end (Mark, Dec 17): empty days (both altitudes null/zero)
 *  drop entirely; a constant-altitude tail working back from the end
 *  keeps at most 3 data points — enough to show completion and the
 *  return to base altitude, not weeks of flat padding. A low base
 *  point (e.g. home 50/50) is real data, not empty, and stays.
 *  opts.trailingOnly skips the leading trim (dated Viewer trips).
 *  @param {{sleepFt?: number|null, maxFt?: number|null,
 *    plannedSleepFt?: number|null, plannedMaxFt?: number|null,
 *    actualSleepFt?: number|null, actualMaxFt?: number|null,
 *    instanceSleepFt?: number|null, instanceMaxFt?: number|null}[]} days
 *  @param {{trailingOnly?: boolean}} [opts]
 *  @returns {{start: number, end: number, trimmedLeading: number,
 *    trimmedTrailing: number}} end exclusive */
export function smartTrimRange(days, opts = {}) {
  const vals = (days || []).map(d => {
    const sleep = d.instanceSleepFt ?? d.actualSleepFt
      ?? d.plannedSleepFt ?? d.sleepFt ?? null;
    const max = d.instanceMaxFt ?? d.actualMaxFt
      ?? d.plannedMaxFt ?? d.maxFt ?? null;
    return { sleep, max, meaningful: Math.max(sleep ?? 0, max ?? 0) > 300,
      empty: !(sleep > 0) && !(max > 0) };
  });
  let start = opts.trailingOnly ? 0 : vals.findIndex(v => v.meaningful);
  if (start < 0) return { start: 0, end: vals.length,
    trimmedLeading: 0, trimmedTrailing: 0 };
  let end = vals.length;
  if (opts.trailingOnly) {
    while (end > start && vals[end - 1].empty) end--;
  } else {
    while (end > start && !vals[end - 1].meaningful) end--;
  }
  const run = (from, dir, sameOnly = false) => { let n = 0; const v = vals[from];
    if (!v || v.sleep == null || v.max == null || v.empty) return 0;
    if (sameOnly && v.sleep !== v.max) return 0;
    for (let i = from; i >= start && i < end; i += dir) {
      if (vals[i].sleep !== v.sleep || vals[i].max !== v.max) break; n++; }
    return n; };
  if (!opts.trailingOnly) {
    const leadRun = run(start, 1, true);
    if (leadRun >= 3) start += leadRun - 1;
  }
  const trailRun = run(end - 1, -1);
  if (trailRun > 3) end -= trailRun - 3;
  return { start, end, trimmedLeading: start,
    trimmedTrailing: vals.length - end };
}
export function displayWindow(merged, opts = {}) {
  if (!merged?.length)
    return { startIndex: 0, endIndex: 0, merged: merged || [],
      trimmedLeading: 0, trimmedTrailing: 0 };
  let start = merged.findIndex(d => d.planned);
  if (start < 0) start = merged.findIndex(d => d.date);
  if (start < 0) start = 0;
  let end = merged.length, trimmedTrailing = 0;
  if (opts.prior || opts.trimTail) {
    // Viewer graphs (planned + completed) truncate the empty/constant
    // tail (Mark, Dec 17); Current Trip keeps its full future plan.
    const trim = smartTrimRange(merged.slice(start),
      { trailingOnly: !opts.prior });
    end = start + trim.end; trimmedTrailing = trim.trimmedTrailing;
    start += trim.start;
  }
  return { startIndex: start, endIndex: end,
    merged: merged.slice(start, end),
    trimmedLeading: start, trimmedTrailing };
}
/** Axis legends at the top of each vertical axis (Mark, Dec 15). */
export function axisLegends(opts = {}) {
  const unit = opts.units === 'si' ? 'm' : 'ft';
  return { left: opts.leftLabel === null ? null : (opts.leftLabel || `Altitude (${unit})`),
    right: opts.rightLabel === undefined
      ? (opts.spo2Range?.label || 'SpO2 %') : opts.rightLabel };
}
const ASSUMED_SOURCE = /assumed|estimate/i;
/** Provenance of one field (sleep or highpoint) of a merged day.
 *  @param {MergedDay} day @param {'sleep'|'highpoint'} series
 *  @param {string} [today] @returns {NodeKind|null} */
export function nodeKindFor(day, series, today) {
  const actualFt = series === 'sleep' ? day.actualSleepFt : day.actualMaxFt;
  const plannedFt = series === 'sleep' ? day.plannedSleepFt : day.plannedMaxFt;
  const past = !day.date || day.date <= (today || localToday());
  if (actualFt != null && past) {
    // Per-field provenance: Dec 12 sleep recorded, Fremont highpoint assumed.
    const src = series === 'highpoint' ? (day.maxSource || day.source) : day.source;
    return ASSUMED_SOURCE.test(src || '') ? 'assumed' : 'recorded';
  }
  if ((plannedFt ?? actualFt) == null) return null;
  return past ? 'assumed' : 'planned';
}
/** One primary node per day+series (recorded value wins, else planned),
 *  plus a smaller hollow planned node when a recorded day also has a
 *  differing plan, so both are queryable. Layer-gated.
 *  @param {MergedDay[]} merged @param {TripChartOpts} [opts]
 *  @returns {DayNode[]} */
export function dayNodes(merged, opts = {}) {
  const layers = layersFromOpts(opts);
  const nodes = [];
  merged.forEach((day, index) => {
    for (const series of ['sleep', 'highpoint']) {
      if (!layers[series]) continue;
      const actualFt = series === 'sleep' ? day.actualSleepFt : day.actualMaxFt;
      const plannedFt = series === 'sleep' ? day.plannedSleepFt : day.plannedMaxFt;
      const kind = nodeKindFor(day, series, opts.today);
      if (kind == null) continue;
      // One node per day+series on the duplicated instance value; the old
      // planned node is NOT drawn beside a recorded day (Mark, Dec 17).
      const instanceFt = series === 'sleep'
        ? (day.instanceSleepFt ?? actualFt ?? plannedFt)
        : (day.instanceMaxFt ?? actualFt ?? plannedFt);
      nodes.push({ index, date: day.date ?? null, series,
        // Viewer (solidLines): one style per curve, no recorded/
        // assumed/planned node variants (Mark, Dec 17).
        kind: opts.solidLines ? 'recorded' : kind,
        valueFt: instanceFt, plannedFt, actualFt,
        source: day.source ?? null,
        label: series === 'sleep' ? (day.campLabel || day.label || '')
          : (day.highpointLabel || ''),
        campLabel: day.campLabel || day.label || '',
        highpointLabel: day.highpointLabel || '', primary: true });
    }
  });
  return nodes;
}
/** Nearest node geometry within maxDist px, or null.
 *  @param {DayNode[]} nodes @param {number} x @param {number} y
 *  @param {number} [maxDist] @returns {DayNode|null} */
export function hitTestNode(nodes, x, y, maxDist = 22) {
  let best = null, bestD = maxDist;
  for (const n of nodes || []) {
    if (n.x == null || n.y == null) continue;
    const d = Math.hypot(n.x - x, n.y - y);
    if (d <= bestD) { best = n; bestD = d; }
  }
  return best;
}
/** Human detail for one day — the hover/pin readout. Shows sleep +
 *  highpoint (recorded and/or planned), SA/CA/AA that day, source/notes,
 *  and relevant recorded data: SpO2/PI/HR entries + feeling check-ins.
 *  @param {MergedDay} day @param {{entries?: Spo2Entry[],
 *    checkins?: Checkin[], saFt?: number|null, caFt?: number|null,
 *    aaFt?: number|null, plannedSaFt?: number|null,
 *    plannedCaFt?: number|null, units?: UnitSystem|string,
 *    today?: string}} [ctx]
 *  @returns {{title: string, kindLabel: string, lines: string[]}} */
export function buildDayDetail(day, ctx = {}) {
  const fmt = v => formatAltitudeFt(v, ctx.units);
  const kinds = ['sleep', 'highpoint'].map(s2 => nodeKindFor(day, s2, ctx.today))
    .filter(Boolean);
  const uniform = !!ctx.solidLines; // Viewer: no provenance variants
  const kindLabel = uniform ? '' : kinds.includes('recorded') ? 'recorded'
    : kinds.includes('assumed') ? 'assumed' : 'planned';
  const field = (label, actualFt, plannedFt, series, place, placeSource) => {
    const kind = nodeKindFor(day, series, ctx.today);
    const instanceFt = series === 'sleep'
      ? (day.instanceSleepFt ?? actualFt ?? plannedFt)
      : (day.instanceMaxFt ?? actualFt ?? plannedFt);
    const glyph = series === 'sleep' ? '●' : '▲';
    // Swatch = node as drawn (Mark, Dec 17): sleep green circle /
    // highpoint orange triangle; recorded filled, assumed half,
    // planned hollow. Missing value: hollow gray.
    const swatch = instanceFt == null
      ? tooltipSwatch(NODE_STYLE[series].shape, '#888', 'hollow')
      : tooltipSwatch(NODE_STYLE[series].shape, NODE_STYLE[series].color,
          uniform || kind === 'recorded' ? 'filled' : kind === 'assumed' ? 'half' : 'hollow');
    // Camp and high-point labels are separate (Mark, Dec 17). Label
    // provenance (placeSource) stays internal — never tagged in the UI.
    const where = place ? ` — ${place}` : '';
    if (instanceFt == null) return { line: `${glyph} ${label}: –${where}`, swatch };
    // Altitude THEN source (Mark, Dec 17): "10,152 ft recorded".
    return { line: uniform ? `${glyph} ${label}: ${fmt(instanceFt)}${where}`
      : `${glyph} ${label}: ${fmt(instanceFt)} ${kind === 'assumed' && actualFt == null
      ? 'assumed from plan' : kind}${where}`, swatch };
  };
  const sleepF = field('Sleep', day.actualSleepFt, day.plannedSleepFt, 'sleep',
    day.campLabel || day.label || '', day.campLabelSource);
  const highF = field('Highpoint', day.actualMaxFt, day.plannedMaxFt, 'highpoint',
    day.highpointLabel || '', day.highpointLabelSource);
  const lines = [sleepF.line, highF.line];
  const swatches = [sleepF.swatch, highF.swatch];
  // Each entry its own line (Mark, Dec 17), line-color swatch matching
  // the graph curve (SA green thick / CA purple thick / AA blue thin).
  const derived = (key, text) => { lines.push(`— ${text}`);
    swatches.push(tooltipSwatch('line', SERIES_STYLE[key].color, 'line',
      { width: SERIES_STYLE[key].width, alpha: SERIES_STYLE[key].alpha })); };
  if (ctx.saFt != null) derived('sa', `SA can sleep at ${fmt(ctx.saFt)}`);
  if (ctx.caFt != null) derived('ca', `CA can climb to ${fmt(ctx.caFt)}`);
  if (ctx.aaFt != null) derived('aa', `AA ${fmt(ctx.aaFt)}`);
  const pushPlain = t => { lines.push(t); swatches.push(null); };
  if (day.source && !uniform) pushPlain(`Source: ${day.source}`);
  const notes = [day.actual?.notes, day.planned?.notes].filter(Boolean);
  for (const n of [...new Set(notes)]) pushPlain(`Note: ${n}`);
  const dayEntries = (ctx.entries || []).filter(e => day.date
    && String(e.timestamp || e.datetimeLabel || '').startsWith(day.date));
  for (const e of dayEntries) {
    const t = String(e.timestamp || '').slice(11, 16);
    pushPlain(`SpO2 ${e.spo2 ?? '–'}% · PI ${e.pi ?? '–'}%`
      + `${e.pi != null && e.pi < 3 ? ' (suspect)' : ''} · HR ${e.hr ?? '–'}`
      + `${t ? ' · ' + t : ''}${e.contextCategory ? ' · ' + e.contextCategory : ''}`
      + `${e.symptoms ? ' · ' + e.symptoms : ''}`);
    if (e.notes) pushPlain(`Entry note: ${e.notes}`);
  }
  const dayCheckins = (ctx.checkins || []).filter(c => c.date === day.date);
  for (const c of dayCheckins)
    pushPlain(`Feeling ${c.context}: composite ${c.composite?.toFixed(1) ?? '–'}/5`
      + `${c.note ? ' · ' + c.note : ''}`);
  if (!uniform && !dayEntries.length && !dayCheckins.length && kindLabel !== 'planned')
    pushPlain('No SpO2 or check-in recorded that day.');
  return { title: `${day.date || ('Day ' + ((day.dayIndex ?? day.index) + 1))}`
      + `${kindLabel ? ' · ' + kindLabel : ''}`,
    kindLabel, lines, swatches, maxLines: 6 };
}
/** Draw one day node: circle = sleep, triangle = highpoint;
 *  filled = recorded, hollow = planned, half = assumed. */
function drawNode(ctx, node, x, y, selected = false) {
  const { color, shape } = NODE_STYLE[node.series];
  const r = node.primary ? 5 : 3.5;
  const path = () => { ctx.beginPath();
    if (shape === 'circle') ctx.arc(x, y, r, 0, 7);
    else { ctx.moveTo(x, y - r - 1); ctx.lineTo(x + r + 1, y + r);
      ctx.lineTo(x - r - 1, y + r); ctx.closePath(); } };
  if (selected) { ctx.strokeStyle = chartTheme().fg; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 7); ctx.stroke(); }
  if (node.kind === 'recorded') {
    path(); ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = chartTheme().card; ctx.lineWidth = 1; ctx.stroke();
  } else if (node.kind === 'planned') {
    // Planned: stroke only, no fill, in the series color (Mark, Dec 15).
    path(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  } else { // assumed: half-filled
    path(); ctx.fillStyle = chartTheme().dark ? '#10141888' : '#ffffff88'; ctx.fill();
    ctx.save(); path(); ctx.clip();
    ctx.fillStyle = color; ctx.fillRect(x - r - 1, y - r - 1, r + 1, 2 * r + 2);
    ctx.restore();
    path(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  }
}
/** Smooth curve through points (quadratic midpoints) — derived SA/CA/AA
 *  only; they carry no nodes. Gaps (null) break the curve. */
function smoothLine(ctx, vals, x, y, color, dash = [], width = 2, alpha = 1) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
  ctx.setLineDash(dash);
  let run = [];
  const flush = () => {
    if (run.length === 1) { ctx.beginPath();
      ctx.arc(run[0][0], run[0][1], width / 2, 0, 7);
      ctx.fillStyle = color; ctx.fill(); }
    else if (run.length > 1) {
      ctx.beginPath(); ctx.moveTo(run[0][0], run[0][1]);
      for (let i = 1; i < run.length - 1; i++) {
        const mx = (run[i][0] + run[i + 1][0]) / 2;
        const my = (run[i][1] + run[i + 1][1]) / 2;
        ctx.quadraticCurveTo(run[i][0], run[i][1], mx, my);
      }
      ctx.lineTo(run.at(-1)[0], run.at(-1)[1]); ctx.stroke();
    }
    run = [];
  };
  vals.forEach((v, i) => { if (v == null) flush(); else run.push([x(i), y(v)]); });
  flush();
  ctx.setLineDash([]); ctx.globalAlpha = 1;
}

/** Legends at the top of the left + right vertical axes. */
function drawAxisLegends(ctx, pad, W, opts = {}) {
  const { left, right } = axisLegends(opts);
  ctx.font = chartFont(true); ctx.globalAlpha = 1;
  if (left) { ctx.fillStyle = chartTheme().mut; ctx.fillText(left, 2, 12); }
  if (opts.rightLabel !== null && right) {
    ctx.fillStyle = opts.rightColor || '#2a7';
    const tw = ctx.measureText(right).width;
    // Mark Dec 17: feeling scale note centered, not clipped at right edge.
    const rx = opts.rightAlign === 'center'
      ? Math.max(pad.l, (pad.l + W - pad.r - tw) / 2) : W - tw - 2;
    ctx.fillText(right, rx, 12);
  }
  ctx.font = chartFont();
}
/** Vertical current-day line; its intersection with the day axis
 *  highlights that date (boxed label on the axis). */
export const TODAY_LABEL = { dateLabelBaseline: 22, boxY: 38, boxH: 15, textBaseline: 50 };
/** Date labels slope 45° down-right (Mark Dec 17): no overlap, no extra
 *  vertical spacing — same bottom pad, labels anchored at tick x. */
export const DATE_LABEL_ANGLE = Math.PI / 4;
/** Slider geometry shared by canvas selection line + DOM overlay handle. */
export function daySliderX(index, n, padL, iw) {
  return padL + iw * (n <= 1 ? 0.5 : index / (n - 1));
}
export function indexAtSliderX(px, n, padL, iw) {
  if (n <= 1) return 0;
  return Math.min(n - 1, Math.max(0, Math.round((px - padL) / iw * (n - 1))));
}
function drawTodayLine(ctx, dates, x, pad, ih, opts = {}) {
  if (opts.showDateAxis === false || opts.showTodayLabel === false) { // line only; today pill on bottom panel
    const i0 = dates.indexOf(opts.today || localToday());
    if (i0 >= 0) { ctx.strokeStyle = PAST_FUTURE_STYLE.todayLineColor;
      ctx.globalAlpha = 0.9; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(x(i0), pad.t); ctx.lineTo(x(i0), pad.t + ih);
      ctx.stroke(); ctx.globalAlpha = 1; }
    return; }
  const today = opts.today || localToday();
  const i = dates.indexOf(today);
  if (i < 0) return;
  ctx.strokeStyle = PAST_FUTURE_STYLE.todayLineColor;
  ctx.globalAlpha = 0.9; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x(i), pad.t); ctx.lineTo(x(i), pad.t + ih);
  ctx.stroke(); ctx.globalAlpha = 1;
  const label = `today ${today.slice(5)}`;
  ctx.font = chartFont(true);
  const tw = ctx.measureText(label).width;
  // Below the horizontal date labels (baseline +22), never over them.
  const iw = opts.plotWidth ?? 10000;
  const lx = Math.min(Math.max(x(i) - tw / 2, pad.l), pad.l + iw - tw);
  ctx.fillStyle = PAST_FUTURE_STYLE.todayLineColor;
  ctx.fillRect(lx - 3, pad.t + ih + TODAY_LABEL.boxY, tw + 6, TODAY_LABEL.boxH);
  ctx.fillStyle = '#101418';
  ctx.fillText(label, lx, pad.t + ih + TODAY_LABEL.textBaseline);
  ctx.font = chartFont();
}
const todayIndexOf = (dates, opts = {}) =>
  dates.indexOf(opts.today || localToday());
/** Past heavier/full-color, future lighter/grayscale-ish. Segments split
 *  at todayIndex (today belongs to both so the line stays continuous). */
function smoothPastFuture(ctx, vals, x, y, color, width, alpha, todayIdx, dash = []) {
  if (todayIdx < 0) { smoothLine(ctx, vals, x, y, grayish(color),
    dash, width * PAST_FUTURE_STYLE.futureWidthScale,
    alpha * PAST_FUTURE_STYLE.futureAlpha); return; }
  const past = vals.map((v, i) => i <= todayIdx ? v : null);
  const future = vals.map((v, i) => i >= todayIdx ? v : null);
  smoothLine(ctx, future, x, y, grayish(color), dash,
    Math.max(1, width * PAST_FUTURE_STYLE.futureWidthScale),
    alpha * PAST_FUTURE_STYLE.futureAlpha);
  smoothLine(ctx, past, x, y, color, dash,
    width * PAST_FUTURE_STYLE.pastWidthScale, alpha);
}
/** Light fill below a curve, down to fillToY (plot bottom). Gaps break
 *  the fill into runs, same as the line. */
function fillBelowCurve(ctx, vals, x, y, color, fillAlpha, fillToY) {
  if (!fillAlpha || fillToY == null) return;
  let run = [];
  const flush = () => { if (run.length > 1) { ctx.beginPath();
      ctx.moveTo(run[0][0], fillToY);
      run.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.lineTo(run.at(-1)[0], fillToY); ctx.closePath();
      ctx.fillStyle = color; ctx.globalAlpha = fillAlpha; ctx.fill();
      ctx.globalAlpha = 1; } run = []; };
  vals.forEach((v, i) => { if (v == null) flush(); else run.push([x(i), y(v)]); });
  flush();
}
function linePastFuture(ctx, vals, x, y, color, width, alpha, todayIdx, dash = [], future = null) {
  const seg = (list, c, w, a, d = dash, cap = 'butt') => { ctx.strokeStyle = c; ctx.lineWidth = w;
    ctx.globalAlpha = a; ctx.setLineDash(d); ctx.lineCap = cap; ctx.beginPath();
    let started = false;
    list.forEach((v, i) => { if (v == null) { started = false; return; }
      started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineCap = 'butt'; };
  const futureVals = todayIdx < 0 ? vals
    : vals.map((v, i) => i >= todayIdx ? v : null);
  // Fill under the WHOLE curve, past included (Mark, Dec 17) — only the
  // line style changes at today, not the fill.
  fillBelowCurve(ctx, vals, x, y, color, future?.fillAlpha, future?.fillToY);
  if (future) seg(futureVals, color, future.width, future.alpha,
    future.dash, future.lineCap || 'butt');
  else seg(futureVals, grayish(color),
    Math.max(1, width * PAST_FUTURE_STYLE.futureWidthScale),
    alpha * PAST_FUTURE_STYLE.futureAlpha);
  if (todayIdx >= 0) seg(vals.map((v, i) => i <= todayIdx ? v : null), color,
    width * PAST_FUTURE_STYLE.pastWidthScale, alpha);
}

/** Attach node geometry + per-day details to the canvas for app.js
 *  hover/pin querying. Returns the geometry nodes. */
function attachNodeQuery(canvas, merged, x, y, opts, modelCtx) {
  const nodes = dayNodes(merged, opts)
    .map(n => ({ ...n, x: x(n.index), y: y(n.valueFt) }));
  canvas._dayNodes = nodes;
  canvas._dayDetails = merged.map((day, i) => buildDayDetail(day,
    { entries: opts.entries, checkins: opts.checkins, units: opts.units,
      today: opts.today, solidLines: opts.solidLines, ...modelCtx(i) }));
  return nodes;
}
function drawNodes(ctx, nodes, selectedIndex) {
  for (const n of nodes) drawNode(ctx, n, n.x, n.y, n.index === selectedIndex);
}


/** Draw vertical day divides + axis ticks/labels under the series.
 *  @param {CanvasRenderingContext2D} ctx @param {(string|null)[]} dates
 *  @param {(i: number) => number} x @param {{l: number, t: number}} pad
 *  @param {number} iw @param {number} ih
 *  @param {{today?: string}} [opts] @returns {void} */
function drawDayDivides(ctx, dates, x, pad, iw, ih, opts = {}) {
  const showDates = opts.showDateAxis !== false;
  const divides = dayDivides(dates, { plotWidth: iw, labelWidth: 34, today: opts.today || localToday() });
  const baseY = pad.t + ih;
  ctx.font = chartFont();
  for (const d of divides) {
    // Vertical day line and axis tick share the day-center x exactly.
    ctx.strokeStyle = '#888';
    ctx.globalAlpha = d.major ? 0.45 : 0.16;
    ctx.lineWidth = d.major ? 1.5 : 1;
    ctx.beginPath(); ctx.moveTo(x(d.lineIndex), pad.t);
    ctx.lineTo(x(d.lineIndex), baseY); ctx.stroke();
    if (showDates) { ctx.strokeStyle = '#888'; ctx.globalAlpha = d.major ? 0.9 : 0.5;
    ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(x(d.tickIndex), baseY);
    ctx.lineTo(x(d.tickIndex), baseY + (d.major ? 8 : 4)); ctx.stroke(); }
    if (showDates && d.label) {
      ctx.globalAlpha = 1; ctx.fillStyle = chartTheme().axis;
      ctx.save();
      ctx.translate(x(d.index), baseY + 12);
      ctx.rotate(DATE_LABEL_ANGLE); // 45° down-right from the tick
      ctx.fillText(d.label, 0, 0);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 0.6; ctx.strokeStyle = '#888'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad.l, baseY); ctx.lineTo(pad.l + iw, baseY); ctx.stroke();
  ctx.globalAlpha = 1;
}


/** Feeling subplot (Mark, Dec 15): recorded feeling categories on their
 *  own aligned subplot below the altitude graph — same day axis/divides,
 *  1–5 rating axis (1 = best at bottom, 5 = worst at top). Toggle stacked
 *  areas vs individual lines; per-category toggles. Stacked is normalized
 *  so the stack top stays on the 1–5 axis: baseline 1, each category band
 *  is (value-1)/enabledCount thick, top = 1 + mean excess (≈ composite).
 *  Points are per check-in, offset within the day (morning/midday/evening). */
export const FEELING_CATEGORIES = [
  { key: 'headache', label: 'Headache', color: '#e6194b' },
  { key: 'nausea', label: 'Nausea/appetite', color: '#f58231' },
  { key: 'dizziness', label: 'Dizziness', color: '#ffe119' },
  { key: 'fatigue', label: 'Fatigue', color: '#3cb44b' },
  { key: 'sleepQuality', label: 'Poor sleep', color: '#4363d8' },
  { key: 'breathlessness', label: 'Breathlessness at rest', color: '#911eb4' },
  { key: 'cough', label: 'Cough', color: '#42d4f4' },
  { key: 'mood', label: 'Low mood/overall', color: '#f032e6' },
];
export const FEELING_CONTEXT_OFFSET = { morning: -0.25, midday: 0, evening: 0.25 };
/** @param {Checkin[]} checkins @param {(string|null)[]} dates day axis
 *  @param {{mode?: string, categories?: Record<string, boolean>}} [opts] */
export function feelingSeries(checkins, dates, opts = {}) {
  const enabled = FEELING_CATEGORIES.filter(c => opts.categories?.[c.key] !== false);
  const dateIndex = new Map(dates.map((d, i) => [d, i]));
  const points = (checkins || [])
    // Garmin-seeded morning check-ins carry no feeling answers; plotting
    // them would fake a 1 (best) reading, so only answered check-ins plot.
    .filter(c => dateIndex.has(c.date)
      && enabled.some(cat => Number.isInteger(Number(c.answers?.[cat.key]))))
    .sort((a, b) => String(a.date).localeCompare(String(b.date))
      || (FEELING_CONTEXT_OFFSET[a.context] ?? 0)
       - (FEELING_CONTEXT_OFFSET[b.context] ?? 0))
    .map(c => {
      const values = {};
      for (const cat of enabled) {
        const v = Number(c.answers?.[cat.key]);
        values[cat.key] = Number.isInteger(v) && v >= 1 && v <= 5 ? v : null;
      }
      let base = 1;
      const stack = enabled.map(cat => {
        const v = values[cat.key];
        const thick = v == null || !enabled.length ? 0 : (v - 1) / enabled.length;
        const band = { key: cat.key, color: cat.color, value: v,
          base, top: base + thick };
        base += thick;
        return band;
      });
      return { index: dateIndex.get(c.date), date: c.date, context: c.context,
        xIndex: dateIndex.get(c.date) + (FEELING_CONTEXT_OFFSET[c.context] ?? 0),
        values, stack, stackTop: base, composite: c.composite ?? null };
    });
  return { mode: opts.mode === 'individual' ? 'individual' : 'stacked',
    categories: enabled, points };
}
/** Feeling runs (Mark Dec 17): connect only neighbouring check-ins
 *  (<= 1.5 days apart); missed check-ins break the line — discontinuous,
 *  never a line skipping unmeasured days. Lone check-in = own run (column).
 *  @param {{xIndex: number}[]} points */
export function feelingRuns(points) {
  const runs = [];
  for (const pt of points || []) {
    const last = runs.at(-1)?.at(-1);
    if (last && pt.xIndex - last.xIndex <= 1.5) runs.at(-1).push(pt);
    else runs.push([pt]);
  }
  return runs;
}
/** Aligned feeling subplot. Same left/right pads as drawTripChart so the
 *  day axis lines up; day divides + 1–5 axis; selection line at
 *  opts.selectedIndex (hover sync with altitude nodes, app.js).
 *  @param {HTMLCanvasElement} canvas @param {MergedDay[]} merged
 *  @param {Checkin[]} checkins @param {TripChartOpts &
 *    {feelingMode?: string, feelingCategories?: Record<string, boolean>}} [opts] */
export function drawFeelingChart(canvas, merged, checkins, opts = {}) {
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 180; setChartFontSize(W);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = chartPad(W, opts), iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(merged.length, 2);
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => pad.t + ih * (1 - (v - 1) / 4); // 1 bottom … 5 top
  ctx.font = chartFont();
  for (let v = 1; v <= 5; v++) {
    ctx.strokeStyle = '#8886'; ctx.beginPath();
    ctx.moveTo(pad.l, y(v)); ctx.lineTo(W - pad.r, y(v)); ctx.stroke();
    ctx.fillStyle = chartTheme().axis;
    // Anchored once on the left (Mark Dec 17): worst 5 top, best 1 bottom.
    ctx.textAlign = 'right';
    ctx.fillText(v === 5 ? 'worst 5' : v === 1 ? 'best 1' : String(v),
      pad.l - 6, y(v) + 3);
    if (pad.showRightAxis) { ctx.textAlign = 'left';
      ctx.fillText(String(v), W - pad.r + 8, y(v) + 3); } // right-side scale
  }
  // No Altitude label here (Mark Dec 17): this panel's axis is feeling.
  drawAxisLegends(ctx, pad, W, { leftLabel: 'feeling', rightLabel: null });
  drawDayDivides(ctx, merged.map(r => r.date ?? null), x, pad, iw, ih, opts);
  drawTodayLine(ctx, merged.map(r => r.date ?? null), x, pad, ih, { ...opts, plotWidth: iw });
  const { mode, categories, points } = feelingSeries(checkins,
    merged.map(r => r.date), { mode: opts.feelingMode,
      categories: opts.feelingCategories });
  canvas._feelingPoints = points.map(pt => ({ ...pt, x: x(pt.xIndex) }));
  canvas._feelingGeom = { pad, iw, n, dates: merged.map(r => r.date ?? null) };
  // No points = same no-data disclaimer as SpO2/HRV/RHR panels (Mark Dec 17).
  if (!points.length) { ctx.fillStyle = chartTheme().axis; ctx.textAlign = 'left';
    ctx.fillText('No feeling readings in this trip range yet.', pad.l + 8, pad.t + ih / 2); }
  const runs = feelingRuns(points);
  if (mode === 'stacked') {
    for (const cat of categories) {
      ctx.fillStyle = cat.color; ctx.globalAlpha = 0.75;
      for (const run of runs) {
        if (run.length === 1) { // lone check-in: stacked column
          const pt = run[0], band = pt.stack.find(b => b.key === cat.key);
          if (band && band.top > band.base)
            ctx.fillRect(x(pt.xIndex) - 4, y(band.top), 8, y(band.base) - y(band.top));
          continue;
        }
        ctx.beginPath();
        run.forEach((pt, i) => { const band = pt.stack.find(b => b.key === cat.key);
          i ? ctx.lineTo(x(pt.xIndex), y(band.top)) : ctx.moveTo(x(pt.xIndex), y(band.top)); });
        [...run].reverse().forEach(pt => { const band = pt.stack.find(b => b.key === cat.key);
          ctx.lineTo(x(pt.xIndex), y(band.base)); });
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // Stack top outline (≈ composite) + check-in dots on top.
    ctx.strokeStyle = chartTheme().fg; ctx.lineWidth = 1.5;
    for (const run of runs) { ctx.beginPath();
      run.forEach((pt, i) => i ? ctx.lineTo(x(pt.xIndex), y(pt.stackTop))
        : ctx.moveTo(x(pt.xIndex), y(pt.stackTop))); ctx.stroke(); }
    ctx.fillStyle = chartTheme().fg;
    for (const pt of points) { ctx.beginPath();
      ctx.arc(x(pt.xIndex), y(pt.stackTop), 2.5, 0, 7); ctx.fill(); }
  } else {
    for (const cat of categories) {
      ctx.strokeStyle = cat.color; ctx.fillStyle = cat.color; ctx.lineWidth = 2;
      for (const run of runs) {
        ctx.beginPath(); let started = false;
        for (const pt of run) { const v = pt.values[cat.key];
          if (v == null) { started = false; continue; }
          started ? ctx.lineTo(x(pt.xIndex), y(v)) : ctx.moveTo(x(pt.xIndex), y(v));
          started = true; }
        ctx.stroke();
      }
      for (const pt of points) { const v = pt.values[cat.key];
        if (v != null) { ctx.beginPath();
          ctx.arc(x(pt.xIndex), y(v), 3, 0, 7); ctx.fill(); } }
    }
  }
  drawSelectionLine(ctx, x, pad, ih, opts.selectedIndex, merged.length, merged.map(r => r.date ?? null), opts.selectedPinned);
}
/** Shared hover/selection vertical line — same day x in every stacked
 *  panel (altitude / feeling / blood oxygen), cross-referenced. */
function drawSelectionLine(ctx, x, pad, ih, selectedIndex, n, dates = [], pinned = false, showLabel = false) {
  if (selectedIndex == null || selectedIndex < 0 || selectedIndex >= n) return;
  const sx = x(selectedIndex);
  // Hover = dashed, pinned = solid (gDoc spec).
  ctx.strokeStyle = chartTheme().fg; ctx.globalAlpha = 0.9; ctx.lineWidth = pinned ? 2.5 : 2;
  ctx.setLineDash(pinned ? [] : [5, 4]);
  ctx.beginPath(); ctx.moveTo(sx, pad.t - 8);
  ctx.lineTo(sx, pad.t + ih); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  if (!showLabel) return; // date pill only on altitude; slider handle carries it
  const label = (pinned ? '📌 ' : '') + (dates[selectedIndex] ? String(dates[selectedIndex]).slice(5)
    : `Day ${selectedIndex + 1}`);
  ctx.font = chartFont(true);
  const tw = ctx.measureText(label).width, bw = tw + 14, bh = 18;
  const bx = Math.min(Math.max(sx - bw / 2, pad.l - 20), pad.l + 10000);
  ctx.fillStyle = chartTheme().fg;
  ctx.beginPath(); ctx.roundRect(bx, pad.t - 26, bw, bh, 9); ctx.fill();
  ctx.fillStyle = chartTheme().bg; ctx.fillText(label, bx + 7, pad.t - 13);
  ctx.font = chartFont();
}


/** Blood-oxygen panel (Mark, Dec 15): SpO2 gets its OWN stacked panel
 *  under altitude + feeling — same day axis/divides/hover line, no more
 *  right axis on the altitude graph. Points + connecting line (gaps
 *  > 3 days break), PI < 3% suspect = hollow red marker, marker shape =
 *  context (morning circle, midday diamond, evening square,
 *  post-hike/highpoint triangle, sleep/bedtime moon-ish half circle,
 *  other cross). X offset within the day from timestamp/context. */
export const SPO2_CONTEXT_MARKERS = [
  { match: /morning|wake/i, shape: 'circle', label: 'morning' },
  { match: /midday|noon|afternoon/i, shape: 'diamond', label: 'midday' },
  { match: /evening|bed|night|sleep/i, shape: 'square', label: 'evening' },
  { match: /hike|post|high|summit|exert/i, shape: 'triangle', label: 'post-hike/highpoint' },
];
export function spo2MarkerFor(entry) {
  const ctxText = entry.contextCategory || entry.context || '';
  return SPO2_CONTEXT_MARKERS.find(m => m.match.test(ctxText))
    || { shape: 'cross', label: 'other' };
}
/** SpO2 lines split by time-of-day context (Mark, Dec 17): morning /
 *  midday / evening are separate lines, each chronological and never
 *  backtracking — one mixed line zig-zagged between morning anchors and
 *  evening/sleep values. Shape+color per series; PI<3% still red X. */
export const SPO2_SERIES = [
  { key: 'morning', label: 'morning', shape: 'circle', color: '#34d399', nominalHour: 7.5 },
  { key: 'midday', label: 'midday', shape: 'circle', color: '#38bdf8', nominalHour: 13 },
  { key: 'evening', label: 'evening', shape: 'circle', color: '#a78bfa', nominalHour: 21 },
];
export function spo2SeriesKey(entry, hour = null) {
  const text = `${entry.contextCategory || ''} ${entry.context || ''}`;
  if (/morning|\bwake\b|woke/i.test(text)) return 'morning';
  if (/evening|bed|night|sleep|nap/i.test(text)) return 'evening';
  if (/midday|noon|afternoon|post|hike|exert|summit|high/i.test(text)) return 'midday';
  if (hour != null) return hour < 4 ? 'evening' : hour < 11 ? 'morning'
    : hour < 17 ? 'midday' : 'evening';
  return 'midday';
}
/** Group points into per-context lines, each sorted by xIndex ascending
 *  (chronological; xIndex is date + time-of-day fraction, so a line can
 *  never move left). Gaps > 3 days break a line into runs. */
export function spo2Lines(points) {
  return SPO2_SERIES.map(series => {
    const pts = (points || []).filter(p => p.series === series.key)
      .slice().sort((a, b) => a.xIndex - b.xIndex);
    const runs = [];
    for (const pt of pts) {
      const run = runs[runs.length - 1];
      if (!run || pt.xIndex - run[run.length - 1].xIndex > 3) runs.push([pt]);
      else run.push(pt);
    }
    return { ...series, points: pts, runs };
  });
}
/** @param {Spo2Entry[]} entries @param {(string|null)[]} dates */
export function spo2Series(entries, dates) {
  const dateIndex = new Map(dates.map((d, i) => [d, i]));
  const points = (entries || [])
    .filter(e => e.spo2 != null && dateIndex.has(
      String(e.timestamp || e.datetimeLabel || '').slice(0, 10)))
    .map(e => {
      const date = String(e.timestamp || e.datetimeLabel || '').slice(0, 10);
      const index = dateIndex.get(date);
      const hm = /T(\d{2}):(\d{2})/.exec(String(e.timestamp || ''));
      const hour = hm ? +hm[1] + +hm[2] / 60 : null;
      const seriesKey = spo2SeriesKey(e, hour);
      const series = SPO2_SERIES.find(s => s.key === seriesKey);
      // x = date + actual time-of-day fraction (nominal context hour when
      // no timestamp): strictly chronological within each series.
      const offset = ((hour ?? series.nominalHour) - 12) / 24;
      const suspect = e.pi != null && e.pi < 3;
      return { kind: 'spo2', index, date, xIndex: index + offset, spo2: e.spo2,
        pi: e.pi ?? null, hr: e.hr ?? null, suspect,
        piQuality: e.pi == null ? 'unknown' : suspect ? 'suspect' : 'good',
        shape: suspect ? 'cross' : series.shape, series: seriesKey,
        color: series.color, contextLabel: series.label,
        context: e.contextCategory || e.context || '', entry: e };
    })
    .sort((a, b) => a.xIndex - b.xIndex);
  return { points, lines: spo2Lines(points),
    range: spo2AxisRange(points.map(pt => pt.spo2)) };
}


/** Unicode node swatch matching drawn marker (tooltip prefix). */
export function nodeSwatch(shape, suspect=false) {
  if (suspect || shape==='cross') return '✕';
  return {circle:'●',square:'■',diamond:'◆',triangle:'▲'}[shape] || '●';
}
export function piReliability(pi) {
  return pi==null ? 'PI unknown' : pi<3 ? 'PI unreliable' : pi<5 ? 'PI ok' : 'PI reliable';
}

/** Detail for one blood-oxygen point — hover tooltip (Mark, Dec 15):
 *  SpO2 + pulse HR + PI + time/context/symptoms. */
export function spo2PointDetail(pt) {
  const e = pt?.entry || pt || {};
  const t = String(e.timestamp || '').slice(11, 16);
  const lines = [
    `${nodeSwatch(pt?.shape, pt?.suspect)} SpO2 ${pt?.spo2 ?? e.spo2 ?? '–'}% (${piReliability(pt?.pi ?? e.pi)}) · pulse HR ${pt?.hr ?? e.hr ?? '–'} bpm · PI ${pt?.pi ?? e.pi ?? '–'}%${(pt?.pi ?? e.pi) != null && (pt?.pi ?? e.pi) < 3 ? ' (suspect, low perfusion)' : ''}`,
  ];
  if (t || pt?.contextLabel || e.contextCategory || e.context)
    lines.push(`${t ? t + ' · ' : ''}${e.contextCategory || pt?.contextLabel || ''}${e.context ? ' — ' + e.context : ''}`);
  if (e.symptoms) lines.push(`Symptoms: ${e.symptoms}`);
  if (e.location) lines.push(`Location: ${e.location}`);
  if (e.notes) lines.push(`Note: ${e.notes}`);
  return { title: `${pt?.date || String(e.timestamp || '').slice(0, 10)} · blood oxygen`, lines };
}
/** Nearest SpO2 point geometry within maxDist px, or null. */
export function hitTestSpo2Point(points, x, y, maxDist = 30) {
  let best = null, bestD = maxDist;
  for (const pt of points || []) {
    if (pt.x == null || pt.y == null) continue;
    const d = Math.hypot(pt.x - x, pt.y - y);
    if (d <= bestD) { best = pt; bestD = d; }
  }
  return best;
}
/** Overnight watch metrics (Mark, Dec 15): HRV (ms, higher generally
 *  better recovered) + resting HR (bpm, rises at altitude then declines
 *  with acclimatization). From morning check-ins and/or log entries;
 *  blank until Mark/Garmin supplies data — nothing seeded/invented.
 *  One point per date (check-in wins over entry, later wins within kind). */
export function watchSeries(checkins, entries, dates) {
  const dateIndex = new Map((dates || []).map((d, i) => [d, i]));
  const byDate = new Map();
  const put = (date, hrv, rhr, source) => {
    if (!dateIndex.has(date) || (hrv == null && rhr == null)) return;
    const prev = byDate.get(date) || { date, index: dateIndex.get(date),
      overnightHrvMs: null, overnightRestingHrBpm: null, source: '' };
    if (hrv != null) prev.overnightHrvMs = hrv;
    if (rhr != null) prev.overnightRestingHrBpm = rhr;
    prev.source = source;
    byDate.set(date, prev);
  };
  for (const e of entries || [])
    put(String(e.timestamp || e.datetimeLabel || '').slice(0, 10),
      e.overnightHrvMs ?? null, e.overnightRestingHrBpm ?? null, 'log entry');
  for (const c of checkins || [])
    put(c.date, c.overnightHrvMs ?? null, c.overnightRestingHrBpm ?? null,
      `${c.context} check-in`);
  const points = [...byDate.values()].sort((a, b) => a.index - b.index);
  const rangeFor = (vals, fallback) => {
    const v = vals.filter(x => x != null && Number.isFinite(x));
    if (!v.length) return fallback;
    let lo = Math.min(...v), hi = Math.max(...v);
    const pad = Math.max(5, (hi - lo) * 0.25);
    lo = Math.max(0, Math.floor((lo - pad) / 5) * 5);
    hi = Math.ceil((hi + pad) / 5) * 5;
    if (hi - lo < 10) hi = lo + 10;
    return { min: lo, max: hi };
  };
  return { points,
    hrvRange: rangeFor(points.map(p => p.overnightHrvMs), { min: 0, max: 100 }),
    rhrRange: rangeFor(points.map(p => p.overnightRestingHrBpm), { min: 40, max: 100 }) };
}
export function watchPointDetail(pt) {
  return { title: `${pt.date} · overnight watch`,
    lines: [`HRV ${pt.overnightHrvMs ?? '–'} ms · resting HR ${pt.overnightRestingHrBpm ?? '–'} bpm`,
      `Source: ${pt.source || 'manual'}`] };
}

/** Combined blood panel (Mark, Dec 15): SpO2 % LEFT axis; pulse/resting
 *  HR bpm and HRV ms as two labeled RIGHT axes side by side. One panel,
 *  no separate watch panel. HR range spans pulse + resting HR. */
export function combinedBloodSeries(entries, checkins, dates) {
  const spo2 = spo2Series(entries, dates);
  const watch = watchSeries(checkins, entries, dates);
  const hrVals = [...spo2.points.map(p => p.hr),
    ...watch.points.map(p => p.overnightRestingHrBpm)]
    .filter(v => v != null && Number.isFinite(v));
  const rangeFor = (vals, fb) => {
    if (!vals.length) return fb;
    const pad = Math.max(5, (Math.max(...vals) - Math.min(...vals)) * 0.25);
    const lo = Math.max(0, Math.floor((Math.min(...vals) - pad) / 5) * 5);
    let hi = Math.ceil((Math.max(...vals) + pad) / 5) * 5;
    if (hi - lo < 10) hi = lo + 10;
    return { min: lo, max: hi };
  };
  return { spo2Points: spo2.points, range: spo2.range,
    watchPoints: watch.points,
    hrRange: rangeFor(hrVals, { min: 40, max: 100 }),
    hrvRange: watch.hrvRange };
}
/** Hover detail for ANY node in combined panel, precise values. */
export function bloodPointDetail(pt) {
  if (!pt || pt.kind === 'spo2') return spo2PointDetail(pt);
  if (pt.kind === 'pulse-hr') return { title: `${pt.date} · pulse HR`,
    lines: [`Pulse HR ${pt.hr} bpm · SpO2 ${pt.spo2}% · PI ${pt.pi ?? '–'}%${pt.suspect ? ' (suspect, PI < 3%)' : ''}`,
      `${String(pt.entry?.timestamp || '').slice(11, 16)} · ${pt.context || pt.contextLabel || ''}`] };
  if (pt.kind === 'resting-hr') return { title: `${pt.date} · resting HR`,
    lines: [`Overnight resting HR ${pt.overnightRestingHrBpm} bpm`,
      `HRV ${pt.overnightHrvMs ?? '–'} ms · Source: ${pt.source || 'manual'}`] };
  return { title: `${pt.date} · HRV`,
    lines: [`Overnight HRV ${pt.overnightHrvMs} ms`,
      `Resting HR ${pt.overnightRestingHrBpm ?? '–'} bpm · Source: ${pt.source || 'manual'}`] };
}
function drawSpo2Marker(ctx, pt, cx, cy) {
  // Color+shape = PI quality (Mark, Dec 15): PI >= 3% filled green
  // context shape; PI < 3% hollow red X (suspect, underreads).
  const r = 5, color = pt.suspect ? '#c33' : (pt.color || '#2a7');
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
  ctx.beginPath();
  if (pt.suspect || pt.shape === 'cross') {
    ctx.moveTo(cx - 5, cy - 5); ctx.lineTo(cx + 5, cy + 5);
    ctx.moveTo(cx + 5, cy - 5); ctx.lineTo(cx - 5, cy + 5);
    ctx.stroke(); return;
  }
  if (pt.shape === 'circle') ctx.arc(cx, cy, r, 0, 7);
  else if (pt.shape === 'diamond') { ctx.moveTo(cx, cy - r - 1);
    ctx.lineTo(cx + r + 1, cy); ctx.lineTo(cx, cy + r + 1);
    ctx.lineTo(cx - r - 1, cy); ctx.closePath(); }
  else if (pt.shape === 'square') ctx.rect(cx - r, cy - r, 2 * r, 2 * r);
  else { ctx.moveTo(cx, cy - r - 1);
    ctx.lineTo(cx + r + 1, cy + r); ctx.lineTo(cx - r - 1, cy + r);
    ctx.closePath(); }
  ctx.fill(); ctx.strokeStyle = chartTheme().card; ctx.lineWidth = 1; ctx.stroke();
}

export function clampDateRange(range,total){
 total=Math.max(1,total||1); let start=Math.max(0,Math.min(total-1,Math.round(range?.start??0)));
 let end=Math.max(start,Math.min(total-1,Math.round(range?.end??total-1)));
 if(end-start<1&&total>1){ if(start<total-1)end=start+1; else start=end-1; }
 return {start,end};}
export function panDateRange(range,delta,total){const r=clampDateRange(range,total);const w=r.end-r.start;
 const start=Math.max(0,Math.min(Math.max(0,total-1-w),r.start+Math.round(delta)));return {start,end:start+w};}
/** Merged stacked chart order (gDoc, Dec 16): Altitude / SpO2+HRV /
 *  thin resting-HR strain / optional Feeling; major date ticks repeat
 *  on every panel (Mark Dec 17), today pill bottom only. */
export const MERGED_PANELS = ['altitude', 'spo2-hrv', 'strain', 'feeling'];
/** Tooltip cap (gDoc): title + at most 3 lines = 4 lines total by
 *  default; panels with more real entries set maxLines to fit them
 *  (altitude title+5; SpO2+HRV title + every reading + HRV).
 *  `swatches` (parallel to lines) is sliced the same way. */
export function limitTooltip(detail, maxLines) {
  if (!detail) return detail;
  // Default cap title+3; altitude detail sets maxLines 6 so Sleep /
  // Highpoint / SA / CA / AA each keep their own line (Mark, Dec 17).
  const cap = maxLines ?? detail.maxLines ?? 4;
  const n = Math.max(0, cap - 1);
  return { ...detail, lines: (detail.lines || []).slice(0, n),
    ...(detail.swatches ? { swatches: detail.swatches.slice(0, n) } : {}) };
}
/** Tooltip node swatch colored/filled exactly as drawn in the graph
 *  (Mark, Dec 17) so hover lines associate with their nodes:
 *  SpO2 orb = time-of-day color (red X when suspect), HRV diamond and
 *  resting-HR circle = strain color + hollow/half/filled pattern.
 *  Rendered as inline SVG by app.js; lines keep their text glyph. */
export function tooltipSwatch(shape, color, pattern = 'filled', extra) {
  return { shape, color, pattern, ...(extra || {}) };
}
/** Tooltip placement (Mark, Dec 17): prefer right of the slice; when
 *  the right side runs out of room, flip to the left of the slice
 *  instead of clamping against the right edge over the graph/slice.
 *  anchorX = slice x in canvas coords. If neither side fits whole
 *  (narrow phone), use the roomier side, clamped inside. Gap is a
 *  generous 28px so the large box sits clear of the slice/nodes
 *  being read (Mark, Dec 17); its background is translucent too. */
export function tooltipLeft(anchorX, tipWidth, width, gap = 28) {
  const maxLeft = Math.max(0, width - tipWidth - 4);
  const right = anchorX + gap;
  if (right <= maxLeft) return right;
  const left = anchorX - gap - tipWidth;
  if (left >= 0) return left;
  return Math.max(0, Math.min(
    (width - anchorX) >= anchorX ? right : left, maxLeft));
}
/** Vertical twin: prefer above the cursor; flip below when the top
 *  runs out of room instead of clamping over the cursor/slice. */
export function tooltipTop(anchorY, tipHeight, height, gap = 20) {
  const maxTop = Math.max(0, height - tipHeight - 4);
  const above = anchorY - gap - tipHeight;
  if (above >= 0) return Math.min(above, maxTop);
  const below = anchorY + gap;
  if (below <= maxTop) return below;
  return Math.max(0, Math.min(
    (height - anchorY) >= anchorY ? below : above, maxTop));
}
/** Mobile tooltip flag (Mark, Dec 17): on phone widths the floating
 *  box covers most of the graph even translucent. Instead it flies
 *  as a compact flag off the slice "pole": pinned to the panel's
 *  top edge when the finger/cursor is in the lower half, bottom
 *  edge when in the upper half — the edge away from where he's
 *  touching/looking, so the slice and most of the panel stay
 *  visible. Horizontally the flag extends away from the pole
 *  (right when the slice is left-of-center, left when right),
 *  clamped inside the panel; poleX is where the flag's pointer
 *  triangle sits so it still points at the slice line. */
export function tooltipFlag(anchorX, anchorY, tipWidth, tipHeight,
  width, height, edge = 6) {
  const side = anchorY > height / 2 ? 'top' : 'bottom';
  const top = side === 'top' ? edge
    : Math.max(edge, height - tipHeight - edge);
  const rawLeft = anchorX <= width / 2 ? anchorX : anchorX - tipWidth;
  const left = Math.max(4, Math.min(rawLeft,
    Math.max(4, width - tipWidth - 4)));
  const poleX = Math.max(10, Math.min(anchorX - left,
    Math.max(10, tipWidth - 10)));
  return { left, top, side, poleX };
}
/** Resting-HR baseline = median of recorded RHR in range (own baseline,
 *  not population). Strain: amber at +4 bpm, red at >= +8 (gDoc). */
export function rhrBaseline(points) {
  const v = (points || []).map(p => p.overnightRestingHrBpm)
    .filter(x => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
export function strainLevel(elevation) {
  if (elevation == null || !Number.isFinite(elevation)) return 'unknown';
  return elevation >= 8 ? 'red' : elevation >= 4 ? 'amber' : 'normal';
}
export const STRAIN_COLORS = { normal: '#4ade80', amber: '#fb923c', red: '#ef4444', unknown: '#888' };
/** Node pattern by strain (Mark Dec 17): normal hollow, elevated half/filled, high filled — color is not the only signal. */
export const STRAIN_PATTERNS = { normal: 'hollow', amber: 'half', red: 'filled', unknown: 'hollow' };
/** User-facing strain meaning (Mark Dec 17): say what the color indicates,
 *  never the color name itself ('amber'/'red' stay internal level keys). */
export const STRAIN_LABELS = { normal: 'normal (<+4)', amber: 'elevated (+4–7)',
  red: 'high (≥+8)', unknown: 'unknown' };
export function strainSeries(checkins, entries, dates) {
  const watch = watchSeries(checkins, entries, dates);
  const baseline = rhrBaseline(watch.points);
  const points = watch.points.map(pt => {
    const elevation = pt.overnightRestingHrBpm != null && baseline != null
      ? pt.overnightRestingHrBpm - baseline : null;
    const level = strainLevel(elevation);
    return { ...pt, kind: 'strain', baseline, elevation, level,
      color: STRAIN_COLORS[level], pattern: STRAIN_PATTERNS[level] };
  });
  return { points, baseline, range: watch.rhrRange, hrvRange: watch.hrvRange };
}
/** Panel tooltip for a snapped day (hover anywhere): hovered panel only,
 *  every data point that day, heart fields show — on days with no
 *  recording (incl. future).
 *  ctx: {entries, checkins, altitudeDetail} */
export function panelTooltip(panel, day, ctx = {}) {
  const date = day?.date || '—';
  const dates = ctx.dates || [date];
  const idx = dates.indexOf(date);
  if (panel === 'altitude')
    return limitTooltip(ctx.altitudeDetail
      || { title: `${date} · altitude`, lines: ['—'] },
      ctx.altitudeDetail?.maxLines ?? 6);
  if (panel === 'spo2-hrv') {
    const c = combinedBloodSeries(ctx.entries || [], ctx.checkins || [], dates);
    const spo2s = visibleSpo2Points(c.spo2Points, ctx.layers)
      .filter(p => p.date === date);
    const watch = c.watchPoints.find(p => p.date === date);
    const strain = strainSeries(ctx.checkins || [], ctx.entries || [], dates)
      .points.find(p => p.date === date);
    const lines = [
      ...(spo2s.length ? spo2s.map(spo2 =>
        `${nodeSwatch(spo2.shape, spo2.suspect)} SpO2 ${spo2.spo2}% · PI ${spo2.pi ?? '–'}% (${piReliability(spo2.pi).replace('PI ','')}) · pulse HR ${spo2.hr ?? '–'} · ${spo2.contextLabel}`)
        : ['○ SpO2 —']),
      watch?.overnightHrvMs != null
        ? `◆ HRV ${watch.overnightHrvMs} ms${strain ? ` · RHR ${STRAIN_LABELS[strain.level]} (+${Math.round(strain.elevation)} vs baseline)` : ''}`
        : '◆ HRV —',
    ];
    // Show ALL data points (Mark, Dec 17): cap sized to the day's
    // lines, else 3+ SpO2 readings push HRV past title+3 and it
    // silently vanishes despite being drawn. maxLines rides through
    // limitTooltip's spread, so app.js re-capping keeps every line.
    return limitTooltip({ title: `${date} · SpO2 + HRV`, lines,
      maxLines: lines.length + 1, swatches: [
      // Same fill/color as drawn: SpO2 orb time color, suspect red X;
      // HRV diamond strain color, hollow when normal (as drawn).
      ...(spo2s.length ? spo2s.map(spo2 => spo2.suspect
        ? tooltipSwatch('cross', '#c33', 'cross')
        : tooltipSwatch('circle', spo2.color, 'filled'))
        : [tooltipSwatch('circle', '#888', 'hollow')]),
      watch?.overnightHrvMs != null
        ? tooltipSwatch('diamond', strain?.color || STRAIN_COLORS.normal,
            strain?.pattern === 'hollow' ? 'hollow' : 'filled')
        : tooltipSwatch('diamond', '#888', 'hollow'),
    ] });
  }
  if (panel === 'strain') {
    const { points, baseline } = strainSeries(ctx.checkins || [], ctx.entries || [], dates);
    const pt = points.find(p => p.date === date);
    return limitTooltip({ title: `${date} · resting-HR strain`, lines: [
      pt?.overnightRestingHrBpm != null
        ? `● Resting HR ${pt.overnightRestingHrBpm} bpm · ${pt.elevation >= 0 ? '+' : ''}${Math.round(pt.elevation)} vs baseline ${Math.round(baseline)} — ${STRAIN_LABELS[pt.level]}`
        : '○ Resting HR —',
    ], swatches: [pt?.overnightRestingHrBpm != null
      // Same strain color + hollow/half/filled pattern as drawn.
      ? tooltipSwatch('circle', pt.color, pt.pattern)
      : tooltipSwatch('circle', '#888', 'hollow')] });
  }
  const feels = (ctx.checkins || []).filter(c => c.date === date && c.composite != null);
  return limitTooltip({ title: `${date} · feeling`, lines: [
    feels.length ? feels.map(c => `■ ${c.context} ${c.composite.toFixed(1)}/5`).join(' · ')
      : 'Feeling —'] });
}
/** Thin resting-HR strain panel: RHR line/nodes colored by elevation over
 *  own baseline (amber +4, red >=+8), baseline dashed. Same day axis. */
export function drawStrainChart(canvas, merged, entries, opts = {}) {
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 110; setChartFontSize(W);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = chartPad(W, opts);
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(merged.length, 2);
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const dates = merged.map(r => r.date ?? null);
  const { points, baseline, range } = strainSeries(opts.checkins || [], entries, dates);
  const y = v => pad.t + ih * (1 - (v - range.min) / (range.max - range.min));
  ctx.font = chartFont();
  for (let i = 0; i <= 2; i++) {
    const v = range.min + (range.max - range.min) * i / 2;
    ctx.strokeStyle = '#8886'; ctx.beginPath();
    ctx.moveTo(pad.l, y(v)); ctx.lineTo(W - pad.r, y(v)); ctx.stroke();
    ctx.fillStyle = '#e80'; ctx.fillText(String(Math.round(v)), pad.l - 30, y(v) + 3);
    if (pad.showRightAxis)
      ctx.fillText(String(Math.round(v)), W - pad.r + 8, y(v) + 3); // right-side RHR scale
  }
  ctx.font = chartFont(true); ctx.fillStyle = '#e80';
  ctx.fillText(`Resting HR bpm${baseline != null ? ` · baseline ${Math.round(baseline)}` : ''}`, pad.l, 14);
  if (pad.showRightAxis) { const t = '● RHR bpm'; // right scale title, right-justified to its values
    ctx.fillText(t, W - pad.r + 8 + ctx.measureText('65').width - ctx.measureText(t).width, 14); }
  ctx.font = chartFont();
  drawDayDivides(ctx, dates, x, pad, iw, ih, opts);
  drawTodayLine(ctx, dates, x, pad, ih, { ...opts, plotWidth: iw });
  if (baseline != null) {
    ctx.strokeStyle = '#888'; ctx.setLineDash([4, 4]); ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(pad.l, y(baseline)); ctx.lineTo(W - pad.r, y(baseline));
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  const pts = points.filter(p => p.overnightRestingHrBpm != null);
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].index - pts[i - 1].index > 3) continue;
    ctx.strokeStyle = pts[i].color; ctx.lineWidth = 2.5; ctx.beginPath();
    ctx.moveTo(x(pts[i - 1].index), y(pts[i - 1].overnightRestingHrBpm));
    ctx.lineTo(x(pts[i].index), y(pts[i].overnightRestingHrBpm)); ctx.stroke();
  }
  const geom = pts.map(pt => ({ ...pt, x: x(pt.index), y: y(pt.overnightRestingHrBpm) }));
  for (const pt of geom) {
    ctx.beginPath(); ctx.arc(pt.x, pt.y, 4.5, 0, 7);
    if (pt.pattern === 'hollow') { ctx.strokeStyle = pt.color; ctx.lineWidth = 2; ctx.stroke(); }
    else if (pt.pattern === 'half') { ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 4.5, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 4.5, 0, 7);
      ctx.strokeStyle = pt.color; ctx.lineWidth = 2; ctx.stroke(); }
    else { ctx.fillStyle = pt.color; ctx.fill();
      ctx.strokeStyle = chartTheme().card; ctx.lineWidth = 1; ctx.stroke(); }
  }
  if (!geom.length) { ctx.fillStyle = chartTheme().axis;
    ctx.fillText('No resting HR in this trip range yet.', pad.l + 8, pad.t + ih / 2); }
  canvas._strainPoints = geom;
  canvas._strainGeom = { pad, iw, n, dates, baseline };
  drawSelectionLine(ctx, x, pad, ih, opts.selectedIndex, merged.length, dates, opts.selectedPinned);
}

/** SpO2+HRV panel (merged chart, Dec 16): SpO2 % left axis (70-100);
 *  HR bpm + HRV ms two right axes side by side, labeled at top.
 *  Pulse HR (orange ●, from SpO2 entries) + overnight resting HR
 *  (orange ■ dashed) share the HR axis; HRV gold ◆ own axis.
 *  Same pads/day axis as altitude+feeling panels. Hover any node.
 *  opts: {checkins, layers, showSpo2 (legacy all-series), showWatch=true,
 *  selectedIndex, today} */
export function drawSpo2Chart(canvas, merged, entries, opts = {}) {
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 210; setChartFontSize(W);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = chartPad(W, opts);
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(merged.length, 2);
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const dates = merged.map(r => r.date ?? null);
  const { spo2Points, range, watchPoints, hrvRange } =
    combinedBloodSeries(entries, opts.checkins || [], dates);
  const strain = strainSeries(opts.checkins || [], entries, dates);
  const strainByDate = new Map(strain.points.map(pt => [pt.date, pt]));
  const layers = layersFromOpts(opts);
  const visiblePoints = visibleSpo2Points(spo2Points, layers);
  const showSpo2 = spo2LayerAnyOn(layers), showWatch = opts.showWatch !== false;
  const y = v => pad.t + ih * (1 - (v - range.min) / (range.max - range.min));
  const yHrv = v => pad.t + ih * (1 - (v - hrvRange.min) / (hrvRange.max - hrvRange.min));
  ctx.font = chartFont();
  for (const v of range.ticks) {
    ctx.strokeStyle = '#8886'; ctx.beginPath();
    ctx.moveTo(pad.l, y(v)); ctx.lineTo(W - pad.r, y(v)); ctx.stroke();
    if (showSpo2) { ctx.fillStyle = chartTheme().mut; ctx.fillText(`${v}%`, pad.l - 34, y(v) + 3); }
  }
  if (showWatch) for (let i = 0; i <= 4; i++) { // HRV right axis kept even narrow (small #)
    const vv = hrvRange.min + (hrvRange.max - hrvRange.min) * i / 4;
    ctx.fillStyle = chartTheme().mut; ctx.fillText(String(Math.round(vv)), W - pad.r + 8, yHrv(vv) + 3);
  }
  ctx.font = chartFont(true);
  if (showSpo2) { ctx.fillStyle = chartTheme().fg;
    ctx.fillText(`● SpO2 % (${range.min}–100)`, pad.l, 14); }
  if (showWatch) { ctx.fillStyle = chartTheme().mut;
    // HRV label right-justified (Mark Dec 17): its right edge aligns with
    // the right edge of the HRV axis values (drawn at W-pad.r+8).
    const hrvTitle = 'HRV ms ◆';
    const valuesRight = W - pad.r + 8
      + Math.max(...[0,1,2,3,4].map(i => ctx.measureText(String(Math.round(
        hrvRange.min + (hrvRange.max - hrvRange.min) * i / 4))).width));
    ctx.fillText(hrvTitle, valuesRight - ctx.measureText(hrvTitle).width, 14); }
  ctx.font = chartFont();
  drawDayDivides(ctx, dates, x, pad, iw, ih, opts);
  drawTodayLine(ctx, dates, x, pad, ih, { ...opts, plotWidth: iw });
  const geom = [];
  if (showSpo2) {
    // Separate morning/midday/evening lines, each chronological (never
    // backtracks); gaps > 3 days break a run.
    ctx.lineWidth = 2; ctx.globalAlpha = 0.85;
    for (const line of spo2Lines(visiblePoints)) {
      ctx.strokeStyle = line.color;
      for (const run of line.runs) {
        if (run.length < 2) continue;
        ctx.beginPath();
        run.forEach((pt, i) => i === 0
          ? ctx.moveTo(x(pt.xIndex), y(pt.spo2))
          : ctx.lineTo(x(pt.xIndex), y(pt.spo2)));
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    for (const pt of visiblePoints) {
      drawSpo2Marker(ctx, pt, x(pt.xIndex), y(pt.spo2));
      geom.push({ ...pt, x: x(pt.xIndex), y: y(pt.spo2) });
    }
  }
  if (showWatch) {
    // HRV only here; pulse HR is tooltip-only, resting HR is the strain
    // panel below. HRV diamond/segment color = RHR strain (amber/red).
    const pts = watchPoints.filter(pt => pt.overnightHrvMs != null);
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].index - pts[i - 1].index > 3) continue;
      ctx.strokeStyle = strainByDate.get(pts[i].date)?.color || STRAIN_COLORS.normal;
      ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.moveTo(x(pts[i - 1].index), yHrv(pts[i - 1].overnightHrvMs));
      ctx.lineTo(x(pts[i].index), yHrv(pts[i].overnightHrvMs)); ctx.stroke();
    }
    for (const pt of pts) {
      const strainPt = strainByDate.get(pt.date); const color = strainPt?.color || STRAIN_COLORS.normal;
      ctx.fillStyle = color; ctx.beginPath();
      ctx.moveTo(x(pt.index), yHrv(pt.overnightHrvMs) - 6);
      ctx.lineTo(x(pt.index) + 6, yHrv(pt.overnightHrvMs));
      ctx.lineTo(x(pt.index), yHrv(pt.overnightHrvMs) + 6);
      ctx.lineTo(x(pt.index) - 6, yHrv(pt.overnightHrvMs));
      ctx.closePath();
      if (strainPt?.pattern === 'hollow') { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); }
      else { ctx.fill(); ctx.strokeStyle = chartTheme().card; ctx.lineWidth = 1; ctx.stroke(); }
      geom.push({ ...pt, kind: 'hrv', x: x(pt.index), y: yHrv(pt.overnightHrvMs) });
    }
  }
  if (!geom.length) {
    ctx.fillStyle = chartTheme().axis;
    ctx.fillText('No SpO2 / HRV readings in this trip range yet.', pad.l + 8, pad.t + ih / 2);
  }
  canvas._spo2Points = geom;
  canvas._spo2Geom = { pad, iw, n, range, hrvRange, dates };
  drawSelectionLine(ctx, x, pad, ih, opts.selectedIndex, merged.length, dates, opts.selectedPinned);
}

// Canvas chart: SA/CA allowance curves (prominent) + sleep altitude vs logged
// points; AA_effective only when opts.showAA.
// Logged altitude = nodes on altitude axis (min 0). SpO2: own panel below.
/** @param {HTMLCanvasElement} canvas @param {ModelRow[]} modelRows
 *  @param {Spo2Entry[]} entries @param {TripChartOpts} [opts]
 *  @returns {void} */
export function drawChart(canvas, modelRows, entries, opts = {}) {
  const layers = layersFromOpts(opts);
  const overlay = opts.tripOverlay?.merged?.length ? opts.tripOverlay : null;
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 320; setChartFontSize(W);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = chartPad(W, { ...opts, t: 30 }), iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const merged = overlay?.merged || [];
  const n = Math.max(overlay ? merged.length : modelRows.length,
    overlay ? 0 : entries.length, 2);
  const align = (model, field) => { const byDate = new Map((model || [])
      .filter(r => r.date).map(r => [r.date, r[field]]));
    const off = opts.displayStartIndex || 0;
    return merged.map((r, i) => (r.date && byDate.has(r.date)) ? byDate.get(r.date)
      : (model?.[i + off]?.[field] ?? null)); };
  const alts = overlay
    ? [...merged.flatMap(r => [layers.sleep ? (r.instanceSleepFt ?? r.actualSleepFt) : null,
        layers.highpoint ? (r.instanceMaxFt ?? r.actualMaxFt) : null]),
      ...(layers.sa ? align(overlay.warpedModel, 'saFt') : []),
      ...(layers.ca ? align(overlay.warpedModel, 'caFt') : []),
      ...(layers.aa ? align(overlay.warpedModel, 'aaEffectiveFt') : [])]
    : [...modelRows.flatMap(r => [layers.sa ? r.saFt : null,
        layers.ca ? r.caFt : null, layers.planned ? r.sleepFt : null,
        layers.aa ? r.aaEffectiveFt : null]),
      ...entries.map(e => layers.highpoint ? e.altitudeFt : null)];
  const { min: lo, max: hi } = altitudeAxisRange(alts);
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => pad.t + ih * (1 - (v - lo) / (hi - lo));
  ctx.font = chartFont(); ctx.strokeStyle = '#8886'; ctx.fillStyle = chartTheme().axis;
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, yy = y(v);
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.fillText(formatAltitudeAxisFt(v, opts.units), 6, yy + 3); }
  // No right axis: SpO2 lives in its own stacked panel (drawSpo2Chart).
  drawAxisLegends(ctx, pad, W, { ...opts, rightLabel: null });
  canvas._chartGeom = { pad, iw, n, dates: overlay ? merged.map(r => r.date ?? null) : [] };
  drawDayDivides(ctx, overlay ? merged.map(r => r.date ?? null)
    : Array.from({ length: n }, () => null), x, pad, iw, ih, opts);
  if (overlay) drawTodayLine(ctx, merged.map(r => r.date ?? null), x, pad, ih, { ...opts, plotWidth: iw });
  const line = (vals2, color, dash = [], width = 2, alpha = 1) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
    ctx.setLineDash(dash); ctx.beginPath(); let started = false;
    vals2.forEach((v, i) => { if (v == null) { started = false; return; }
      started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
  if (overlay) {
    // Duplicated trip instance only (Mark, Dec 17): past days actual-updated,
    // future days copied planned values. No old planned lines/nodes and no
    // faint original SA/CA — original plan data stays stored, undrawn.
    // Derived SA/CA/AA: smooth curves, no nodes.
    const ti = todayIndexOf(merged.map(r => r.date ?? null), opts);
    if (layers.aa) smoothPastFuture(ctx, align(overlay.warpedModel, 'aaEffectiveFt'), x, y,
      SERIES_STYLE.aa.color, SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha, ti);
    if (layers.sa) smoothPastFuture(ctx, align(overlay.warpedModel, 'saFt'), x, y,
      SERIES_STYLE.sa.color, SERIES_STYLE.sa.width, 1, ti);
    if (layers.ca) smoothPastFuture(ctx, align(overlay.warpedModel, 'caFt'), x, y,
      SERIES_STYLE.ca.color, SERIES_STYLE.ca.width, 1, ti);
    if (layers.highpoint) linePastFuture(ctx, merged.map(r => r.instanceMaxFt ?? r.actualMaxFt), x, y, NODE_STYLE.highpoint.color, 1.5, 0.7, ti, [2, 3], { ...FUTURE_LINE_STYLE.highpoint, fillToY: pad.t + ih });
    if (layers.sleep) linePastFuture(ctx, merged.map(r => r.instanceSleepFt ?? r.actualSleepFt), x, y, NODE_STYLE.sleep.color, 1.5, 0.7, ti, [], { ...FUTURE_LINE_STYLE.sleep, fillToY: pad.t + ih });
    // Day nodes on top: hover/tap to query, click to pin (app.js).
    const saA = align(overlay.warpedModel, 'saFt'), caA = align(overlay.warpedModel, 'caFt');
    const aaA = align(overlay.warpedModel, 'aaEffectiveFt');
    drawNodes(ctx, attachNodeQuery(canvas, merged, x, y,
      { ...opts, entries: opts.entries || entries },
      i => ({ saFt: saA[i], caFt: caA[i], aaFt: aaA[i] })), opts.selectedIndex);
    drawSelectionLine(ctx, x, pad, ih, opts.selectedIndex, merged.length, merged.map(r => r.date ?? null), opts.selectedPinned, true);
    return;
  }
  if (layers.planned) line(modelRows.map(r => r.sleepFt), '#888', [5, 4]);
  if (layers.aa) smoothLine(ctx, modelRows.map(r => r.aaEffectiveFt), x, y,
    SERIES_STYLE.aa.color, [], SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha);
  if (layers.sa) smoothLine(ctx, modelRows.map(r => r.saFt), x, y,
    SERIES_STYLE.sa.color, [], SERIES_STYLE.sa.width);
  if (layers.ca) smoothLine(ctx, modelRows.map(r => r.caFt), x, y,
    SERIES_STYLE.ca.color, [], SERIES_STYLE.ca.width);
  // Logged-entry nodes (recorded) — queryable like trip day nodes.
  canvas._dayNodes = entries.map((e, i) => e.altitudeFt == null ? null
    : { index: i, date: String(e.timestamp || '').slice(0, 10) || null,
        series: 'highpoint', kind: 'recorded', valueFt: e.altitudeFt,
        plannedFt: null, actualFt: e.altitudeFt, source: 'logged entry',
        label: e.location || '', primary: true, x: x(i), y: y(e.altitudeFt) })
    .filter(Boolean);
  canvas._dayDetails = entries.map((e, i) => ({ title:
      `${e.timestamp || e.datetimeLabel || ('Entry ' + (i + 1))} · recorded`,
    kindLabel: 'recorded', maxLines: 7, lines: [
      `▲ Altitude ${formatAltitudeFt(e.altitudeFt, opts.units)}`
        + `${e.location ? ' · ' + e.location : ''}`,
      `SpO2 ${e.spo2 ?? '–'}% · PI ${e.pi ?? '–'}%`
        + `${e.pi != null && e.pi < 3 ? ' (suspect)' : ''} · HR ${e.hr ?? '–'}`,
      // Each entry its own line (Mark, Dec 17).
      ...(modelRows[i] ? [`— SA can sleep at ${formatAltitudeFt(modelRows[i].saFt, opts.units)}`,
        `— CA can climb to ${formatAltitudeFt(modelRows[i].caFt, opts.units)}`] : []),
      ...(e.symptoms ? [`Symptoms: ${e.symptoms}`] : []),
      ...(e.notes ? [`Note: ${e.notes}`] : [])],
    swatches: [
      tooltipSwatch('triangle', NODE_STYLE.highpoint.color, 'filled'),
      null,
      ...(modelRows[i] ? [
        tooltipSwatch('line', SERIES_STYLE.sa.color, 'line',
          { width: SERIES_STYLE.sa.width, alpha: SERIES_STYLE.sa.alpha }),
        tooltipSwatch('line', SERIES_STYLE.ca.color, 'line',
          { width: SERIES_STYLE.ca.width, alpha: SERIES_STYLE.ca.alpha })] : []),
      ...(e.symptoms ? [null] : []),
      ...(e.notes ? [null] : [])] }));
  if (layers.highpoint) drawNodes(ctx, canvas._dayNodes, opts.selectedIndex);
  drawSelectionLine(ctx, x, pad, ih, opts.selectedIndex, n, [], opts.selectedPinned, true);
}

/** Planned vs actual overlay: SA (can sleep at) + CA (can climb to) from the
 *  actual-merged model, thick and default on — the decision curves. Planned
 *  sleep (grey dashed) + planned max (grey dotted), actual sleep/max (orange).
 *  AA_effective (planned + merged) thin/faded, visible by default, toggleable.
 *  SpO2 and feeling live in aligned stacked panels below (own axes).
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
  const show = { showSA: layers.sa, showCA: layers.ca, showAA: layers.aa, showSpo2: spo2LayerAnyOn(layers), showSymptoms: layers.symptoms };
  const dpr = globalThis.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640, H = canvas.clientHeight || 320; setChartFontSize(W);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const pad = chartPad(W, { ...opts, t: 30 }), iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = Math.max(merged.length, 2);
  const alts = [...merged.flatMap(r => [layers.sleep ? (r.instanceSleepFt ?? r.actualSleepFt) : null,
      layers.highpoint ? (r.instanceMaxFt ?? r.actualMaxFt) : null]),
    ...(show.showSA ? mergedModel.map(r => r.saFt) : []),
    ...(show.showCA ? mergedModel.map(r => r.caFt) : []),
    ...(show.showAA ? mergedModel.map(r => r.aaEffectiveFt) : [])]
  const { min: lo, max: hi } = altitudeAxisRange(alts);
  const x = i => pad.l + iw * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => pad.t + ih * (1 - (v - lo) / (hi - lo));
  ctx.font = chartFont(); ctx.strokeStyle = '#8886'; ctx.fillStyle = chartTheme().axis;
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, yy = y(v);
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.fillText(formatAltitudeAxisFt(v, opts.units), 6, yy + 3);
    if (pad.showRightAxis)
      ctx.fillText(formatAltitudeAxisFt(v, opts.units), W - pad.r + 8, yy + 3); }
  drawAxisLegends(ctx, pad, W, { ...opts, rightLabel: null });
  canvas._chartGeom = { pad, iw, n, dates: merged.map(r => r.date ?? null) };
  drawDayDivides(ctx, merged.map(r => r.date ?? null), x, pad, iw, ih, opts);
  drawTodayLine(ctx, merged.map(r => r.date ?? null), x, pad, ih, { ...opts, plotWidth: iw });
  const line = (vals, color, dash = [], width = 2, alpha = 1) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
    ctx.setLineDash(dash); ctx.beginPath(); let started = false;
    vals.forEach((v, i) => { if (v == null) { started = false; return; }
      started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
  // model rows align to merged indexes when every day has sleepFt (seeded trips do);
  // map by date when available to stay honest if a day is missing sleep.
  const align = (model, field) => { const byDate = new Map(model.filter(r => r.date).map(r => [r.date, r[field]]));
    const off = opts.displayStartIndex || 0;
    return merged.map((r, i) => (r.date && byDate.has(r.date)) ? byDate.get(r.date)
      : (model[i + off]?.[field] ?? null)); };
  // Duplicated instance only: no old planned sleep/max lines, no faint
  // original SA/CA (Mark, Dec 17). plannedModel arg kept for callers.
  // Derived SA/CA/AA: smooth curves, no nodes.
  const ti = todayIndexOf(merged.map(r => r.date ?? null), opts);
  if (opts.solidLines) {
    // Trip Viewer: full-size solid lines (Mark, Dec 17) — no
    // past/future thinning, graying, or dash/dot. Same light fill
    // below sleep/highpoint as Current Trip (Mark, Dec 17), drawn
    // first so no fill washes over a line.
    if (layers.highpoint) fillBelowCurve(ctx,
      merged.map(r => r.instanceMaxFt ?? r.actualMaxFt), x, y,
      NODE_STYLE.highpoint.color, VIEWER_LINE_STYLE.highpoint.fillAlpha,
      pad.t + ih);
    if (layers.sleep) fillBelowCurve(ctx,
      merged.map(r => r.instanceSleepFt ?? r.actualSleepFt), x, y,
      NODE_STYLE.sleep.color, VIEWER_LINE_STYLE.sleep.fillAlpha,
      pad.t + ih);
    if (show.showAA) smoothLine(ctx, align(mergedModel, 'aaEffectiveFt'), x, y,
      SERIES_STYLE.aa.color, [], SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha);
    if (show.showSA) smoothLine(ctx, align(mergedModel, 'saFt'), x, y,
      SERIES_STYLE.sa.color, [], SERIES_STYLE.sa.width, 1);
    if (show.showCA) smoothLine(ctx, align(mergedModel, 'caFt'), x, y,
      SERIES_STYLE.ca.color, [], SERIES_STYLE.ca.width, 1);
    if (layers.highpoint) line(merged.map(r => r.instanceMaxFt ?? r.actualMaxFt),
      NODE_STYLE.highpoint.color, VIEWER_LINE_STYLE.highpoint.dash,
      VIEWER_LINE_STYLE.highpoint.width, VIEWER_LINE_STYLE.highpoint.alpha);
    if (layers.sleep) line(merged.map(r => r.instanceSleepFt ?? r.actualSleepFt),
      NODE_STYLE.sleep.color, VIEWER_LINE_STYLE.sleep.dash,
      VIEWER_LINE_STYLE.sleep.width, VIEWER_LINE_STYLE.sleep.alpha);
  } else {
    if (show.showAA)
      smoothPastFuture(ctx, align(mergedModel, 'aaEffectiveFt'), x, y, SERIES_STYLE.aa.color,
        SERIES_STYLE.aa.width, SERIES_STYLE.aa.alpha, ti);
    if (show.showSA) smoothPastFuture(ctx, align(mergedModel, 'saFt'), x, y, SERIES_STYLE.sa.color,
      SERIES_STYLE.sa.width, 1, ti);
    if (show.showCA) smoothPastFuture(ctx, align(mergedModel, 'caFt'), x, y, SERIES_STYLE.ca.color,
      SERIES_STYLE.ca.width, 1, ti);
    if (layers.highpoint) linePastFuture(ctx, merged.map(r => r.instanceMaxFt ?? r.actualMaxFt), x, y, NODE_STYLE.highpoint.color, 1.5, 0.7, ti, [2, 3], { ...FUTURE_LINE_STYLE.highpoint, fillToY: pad.t + ih });
    if (layers.sleep) linePastFuture(ctx, merged.map(r => r.instanceSleepFt ?? r.actualSleepFt), x, y, NODE_STYLE.sleep.color, 1.5, 0.7, ti, [], { ...FUTURE_LINE_STYLE.sleep, fillToY: pad.t + ih });
  }
  // Day nodes on top: hover/tap to query, click to pin (app.js).
  const saA = align(mergedModel, 'saFt'), caA = align(mergedModel, 'caFt');
  const aaA = align(mergedModel, 'aaEffectiveFt');
  drawNodes(ctx, attachNodeQuery(canvas, merged, x, y,
    { ...opts, entries, checkins },
    i => ({ saFt: saA[i], caFt: caA[i], aaFt: aaA[i] })), opts.selectedIndex);
  drawSelectionLine(ctx, x, pad, ih, opts.selectedIndex, merged.length, merged.map(r => r.date ?? null), opts.selectedPinned, true);
  // SpO2 + feeling composite live in aligned stacked panels below
  // (drawSpo2Chart / drawFeelingChart); nothing on a right axis here.
  // Feeling composite now lives in the aligned subplot below
  // (drawFeelingChart); no diamonds on the altitude axis.
}
