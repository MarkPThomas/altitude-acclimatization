// Graph series builder — pure, tested. One point per trip day with every
// series the Current Trip tab draws:
//   recorded actual sleep/highpoint history, planned sleep/max,
//   and AA_effective/SA/CA curves split into "assumed past" (model run on
//   recorded actuals where logged, planned where a past day has no actual)
//   and "projected future" (planned days continuing the SAME simulation,
//   so the projection carries the state the recorded trend produced).
import { simulate, type ModelParams } from './model.ts';
import type { MergedDay } from './trips.ts';
import { formatAltitudeFt, type UnitSystem } from './units.ts';

export type GraphPhase = 'past' | 'future';
export interface GraphPoint {
  index: number; date: string | null; label: string; phase: GraphPhase;
  isToday: boolean;
  plannedSleepFt: number | null; plannedMaxFt: number | null;
  actualSleepFt: number | null; actualMaxFt: number | null;
  /** True when this past day's model input is a recorded actual, false when
   *  the past is assumed from plan (no actual logged that day). */
  recorded: boolean;
  aaEffectiveFt: number | null; saFt: number | null; caFt: number | null;
  /** Original plan-only SA/CA/AA (faint comparison behind warped curves). */
  plannedSaFt: number | null; plannedCaFt: number | null;
  plannedAaFt: number | null;
  /** Day-node provenance per field (filled/stroke-only/half in the UI). */
  sleepNodeKind: NodeKind | null; highpointNodeKind: NodeKind | null;
  source: string | null; notes: string;
}
export interface GraphSeries {
  points: GraphPoint[];
  todayIndex: number; // -1 when today is outside the trip range
  yMinFt: number; yMaxFt: number;
}

/** Build graph points from merged planned/actual days. `today` is a local
 *  YYYY-MM-DD string; days <= today are past (assumed/recorded), later days
 *  are projected. Future actuals (logged ahead) still show as recorded
 *  markers but the projection runs on plan. */
export function buildGraphSeries(
  days: MergedDay[], today: string, params: Partial<ModelParams> = {},
): GraphSeries {
  // Model input sequence: past = effective (actual ?? planned),
  // future = planned (fall back to actual/effective if no plan that day).
  // Warped inputs (Mark, Dec 15): past days actual stats replace planned
  // fieldwise; future stays planned; one continuous simulation, so
  // actuals warp the whole future SA/CA curve.
  const inputs = days.map(d => {
    const past = !d.date || d.date <= today;
    const sleepFt = past ? (d.actualSleepFt ?? d.plannedSleepFt)
      : (d.plannedSleepFt ?? d.actualSleepFt);
    const maxFt = past ? (d.actualMaxFt ?? d.plannedMaxFt ?? sleepFt)
      : (d.plannedMaxFt ?? d.actualMaxFt ?? sleepFt);
    return { sleepFt, maxFt, exertion: d.exertion ?? 1, hours: d.hours ?? 8 };
  });
  const plannedInputs = days.map(d => ({
    sleepFt: d.plannedSleepFt ?? d.actualSleepFt,
    maxFt: d.plannedMaxFt ?? d.actualMaxFt ?? d.plannedSleepFt ?? d.actualSleepFt,
    exertion: d.exertion ?? 1, hours: d.hours ?? 8,
  }));
  const usableIdx = inputs.map((v, i) => (v.sleepFt != null ? i : -1)).filter(i => i >= 0);
  const rows = simulate(usableIdx.map(i => ({
    sleepFt: inputs[i].sleepFt as number,
    maxFt: inputs[i].maxFt ?? (inputs[i].sleepFt as number),
    exertion: inputs[i].exertion, hours: inputs[i].hours,
  })), params);
  const modelByIndex = new Map(usableIdx.map((dayIdx, k) => [dayIdx, rows[k]]));
  const plannedUsable = plannedInputs.map((v, i) => (v.sleepFt != null ? i : -1))
    .filter(i => i >= 0);
  const plannedRows = simulate(plannedUsable.map(i => ({
    sleepFt: plannedInputs[i].sleepFt as number,
    maxFt: plannedInputs[i].maxFt ?? (plannedInputs[i].sleepFt as number),
    exertion: plannedInputs[i].exertion, hours: plannedInputs[i].hours,
  })), params);
  const plannedByIndex = new Map(plannedUsable.map((dayIdx, k) => [dayIdx, plannedRows[k]]));

  const points: GraphPoint[] = days.map((d, i) => {
    const m = modelByIndex.get(i);
    return {
      index: i, date: d.date, label: d.label || '',
      phase: (!d.date || d.date <= today) ? 'past' : 'future',
      isToday: d.date === today,
      plannedSleepFt: d.plannedSleepFt, plannedMaxFt: d.plannedMaxFt,
      actualSleepFt: d.actualSleepFt, actualMaxFt: d.actualMaxFt,
      recorded: d.hasActual,
      aaEffectiveFt: m?.aaEffectiveFt ?? null,
      saFt: m?.saFt ?? null, caFt: m?.caFt ?? null,
      plannedSaFt: plannedByIndex.get(i)?.saFt ?? null,
      plannedCaFt: plannedByIndex.get(i)?.caFt ?? null,
      plannedAaFt: plannedByIndex.get(i)?.aaEffectiveFt ?? null,
      sleepNodeKind: nodeKindFor(d, 'sleep', today),
      highpointNodeKind: nodeKindFor(d, 'highpoint', today),
      source: d.source,
      notes: [d.actual?.notes, d.planned?.notes].filter(Boolean)
        .filter((v, j, a) => a.indexOf(v) === j).join(' · '),
    };
  });

  const vals: number[] = [];
  for (const p of points) {
    for (const v of [p.plannedSleepFt, p.plannedMaxFt, p.actualSleepFt,
      p.actualMaxFt, p.aaEffectiveFt, p.saFt]) if (v != null) vals.push(v);
    // CA sits 4,000 ft above SA; including it always would squash the
    // sleep/highpoint history, so it only stretches the scale when a
    // planned/actual max approaches it. (Graph can toggle CA on.)
  }
  const range = altitudeAxisRange(vals);
  return {
    points,
    todayIndex: points.findIndex(p => p.isToday),
    yMinFt: range.min, yMaxFt: range.max,
  };
}


/** Day nodes (Mark, Dec 15): query days ON the chart, not in a list.
 *  Sleep (circle) + highpoint (triangle) get a node per day; derived
 *  SA/CA/AA stay smooth with NO nodes. Fill = provenance: filled =
 *  recorded, planned = stroke only (no fill), half = assumed (seed-assumed/estimate,
 *  or past day with no actual where plan stands in). Mirror of PWA
 *  chart.js dayNodes/buildDayDetail — keep in sync. */
export type NodeKind = 'recorded' | 'planned' | 'assumed';
export const DERIVED_SERIES = ['sa', 'ca', 'aa'] as const; // smooth, no nodes
const ASSUMED_SOURCE = /assumed|estimate/i;
export function nodeKindFor(
  day: Pick<MergedDay, 'actualSleepFt' | 'actualMaxFt' | 'plannedSleepFt'
    | 'plannedMaxFt' | 'source' | 'date'>,
  series: 'sleep' | 'highpoint', today: string,
): NodeKind | null {
  const actualFt = series === 'sleep' ? day.actualSleepFt : day.actualMaxFt;
  const plannedFt = series === 'sleep' ? day.plannedSleepFt : day.plannedMaxFt;
  if (actualFt != null)
    return ASSUMED_SOURCE.test(day.source || '') ? 'assumed' : 'recorded';
  if (plannedFt == null) return null;
  return (!day.date || day.date <= today) ? 'assumed' : 'planned';
}
export interface DayNode {
  index: number; date: string | null; series: 'sleep' | 'highpoint';
  kind: NodeKind; valueFt: number; primary: boolean;
}
/** Primary node per day+series + smaller stroke-only planned node when a
 *  recorded day's plan differs. Layer-gated like the PWA. */
export function dayNodes(points: GraphPoint[], layers?: Partial<Layers>): DayNode[] {
  const on = (k: LayerKey) => layers?.[k] ?? true;
  const nodes: DayNode[] = [];
  for (const p of points) {
    for (const series of ['sleep', 'highpoint'] as const) {
      if (!on(series)) continue;
      const kind = series === 'sleep' ? p.sleepNodeKind : p.highpointNodeKind;
      const actualFt = series === 'sleep' ? p.actualSleepFt : p.actualMaxFt;
      const plannedFt = series === 'sleep' ? p.plannedSleepFt : p.plannedMaxFt;
      if (kind == null) continue;
      if (kind === 'planned' && !on('planned')) continue;
      const valueFt = actualFt ?? plannedFt;
      if (valueFt == null) continue;
      nodes.push({ index: p.index, date: p.date, series, kind, valueFt, primary: true });
      if (on('planned') && actualFt != null && plannedFt != null && plannedFt !== actualFt)
        nodes.push({ index: p.index, date: p.date, series, kind: 'planned',
          valueFt: plannedFt, primary: false });
    }
  }
  return nodes;
}
/** Nearest node (geometry attached by the screen) within maxDist px. */
export function hitTestNode<T extends DayNode & { x?: number; y?: number }>(
  nodes: T[], x: number, y: number, maxDist = 28,
): T | null {
  let best: T | null = null; let bestD = maxDist;
  for (const n of nodes) {
    if (n.x == null || n.y == null) continue;
    const d = Math.hypot(n.x - x, n.y - y);
    if (d <= bestD) { best = n; bestD = d; }
  }
  return best;
}
export interface DayDetail { title: string; kindLabel: string; lines: string[] }
/** Tap readout for one day: sleep/highpoint recorded+planned, SA/CA/AA,
 *  source/notes, SpO2/PI/HR entries + feeling check-ins that day. */
export function buildDayDetail(
  p: GraphPoint,
  ctx: { entries?: { timestamp: string; spo2?: number | null;
      pi?: number | null; hr?: number | null; contextCategory?: string;
      symptoms?: string; notes?: string }[];
    checkins?: { date: string | null; context: string;
      composite: number | null; note?: string }[];
    units?: UnitSystem } = {},
): DayDetail {
  const fmt = (v: number | null) => formatAltitudeFt(v, ctx.units ?? 'imperial');
  const kinds = [p.sleepNodeKind, p.highpointNodeKind].filter(Boolean);
  const kindLabel = kinds.includes('recorded') ? 'recorded'
    : kinds.includes('assumed') ? 'assumed' : 'planned';
  const field = (label: string, actualFt: number | null, plannedFt: number | null) => {
    if (actualFt != null && plannedFt != null && actualFt !== plannedFt)
      return `${label}: recorded ${fmt(actualFt)} · planned ${fmt(plannedFt)}`;
    if (actualFt != null)
      return `${label}: ${ASSUMED_SOURCE.test(p.source || '') ? 'assumed' : 'recorded'} ${fmt(actualFt)}`;
    if (plannedFt != null)
      return `${label}: ${kindLabel === 'assumed' ? 'assumed from plan' : 'planned'} ${fmt(plannedFt)}`;
    return `${label}: –`;
  };
  const lines = [
    field('Sleep', p.actualSleepFt, p.plannedSleepFt),
    field('Highpoint', p.actualMaxFt, p.plannedMaxFt),
  ];
  if (p.saFt != null || p.caFt != null)
    lines.push(`SA can sleep at ${fmt(p.saFt)} · CA can climb to ${fmt(p.caFt)}`
      + (p.aaEffectiveFt != null ? ` · AA ${fmt(p.aaEffectiveFt)}` : ''));
  if (p.plannedSaFt != null && p.saFt != null && Math.abs(p.plannedSaFt - p.saFt) >= 1)
    lines.push(`Original planned SA ${fmt(p.plannedSaFt)} · CA ${fmt(p.plannedCaFt)}`);
  if (p.source) lines.push(`Source: ${p.source}`);
  if (p.notes) lines.push(`Note: ${p.notes}`);
  const dayEntries = (ctx.entries || []).filter(e =>
    p.date && e.timestamp.startsWith(p.date));
  for (const e of dayEntries) {
    const t = e.timestamp.slice(11, 16);
    lines.push(`SpO₂ ${e.spo2 ?? '–'}% · PI ${e.pi ?? '–'}%`
      + `${e.pi != null && e.pi < 3 ? ' (suspect)' : ''} · HR ${e.hr ?? '–'}`
      + `${t ? ' · ' + t : ''}${e.contextCategory ? ' · ' + e.contextCategory : ''}`
      + `${e.symptoms ? ' · ' + e.symptoms : ''}`);
    if (e.notes) lines.push(`Entry note: ${e.notes}`);
  }
  const dayCheckins = (ctx.checkins || []).filter(c => c.date === p.date);
  for (const c of dayCheckins)
    lines.push(`Feeling ${c.context}: composite ${c.composite?.toFixed(1) ?? '–'}/5`
      + `${c.note ? ' · ' + c.note : ''}`);
  if (!dayEntries.length && !dayCheckins.length && kindLabel !== 'planned')
    lines.push('No SpO₂ or check-in recorded that day.');
  return { title: `${p.date || ('Day ' + (p.index + 1))}`
      + `${p.label ? ' — ' + p.label : ''}${p.isToday ? ' · today' : ''} · ${kindLabel}`,
    kindLabel, lines };
}

/** Shared layer set (Mark, Dec 15) — same keys/defaults as PWA chart.js
 *  LAYERS; persisted in kv by Graph.tsx. */
export const LAYERS = [
  { key: 'sa', label: 'SA — can sleep at', defaultOn: true },
  { key: 'ca', label: 'CA — can climb to', defaultOn: true },
  { key: 'sleep', label: 'Recorded sleep', defaultOn: true },
  { key: 'highpoint', label: 'Recorded highpoint', defaultOn: true },
  { key: 'planned', label: 'Planned (incl. original SA/CA faint)', defaultOn: true },
  { key: 'aa', label: 'AA effective (secondary)', defaultOn: true },
  { key: 'spo2', label: 'SpO2', defaultOn: true },
  { key: 'symptoms', label: 'Feeling composite', defaultOn: true },
  { key: 'watch', label: 'HR / HRV (right axes)', defaultOn: true },
] as const;
export type LayerKey = typeof LAYERS[number]['key'];
export type Layers = Record<LayerKey, boolean>;
export function normalizeLayers(raw: unknown): Layers {
  const r = (raw && typeof raw === 'object') ? raw as Record<string, unknown> : {};
  return Object.fromEntries(LAYERS.map(l =>
    [l.key, typeof r[l.key] === 'boolean' ? r[l.key] : l.defaultOn])) as Layers;
}
/** Legend swatches (Mark, Dec 15): sample line per checkbox/chip —
 *  color, thickness, dash, opacity, marker — as drawn. Mirror of PWA
 *  LAYER_SWATCHES (mobile palette). */
export const LAYER_SWATCHES: Record<LayerKey, {
  color: string; width: number; dash: number[]; alpha: number;
  marker: string | null;
}> = {
  sa: { color: '#35d07f', width: 3.5, dash: [], alpha: 1, marker: null },
  ca: { color: '#b388ff', width: 3.5, dash: [], alpha: 1, marker: null },
  sleep: { color: '#7fd08c', width: 3, dash: [], alpha: 1, marker: 'circle-filled' },
  highpoint: { color: '#ffb454', width: 2.5, dash: [2, 3], alpha: 1, marker: 'diamond-filled' },
  planned: { color: '#6ea8c9', width: 2, dash: [6, 4], alpha: 0.9, marker: 'circle-hollow' },
  aa: { color: '#ff9a8a', width: 1.25, dash: [], alpha: 0.45, marker: null },
  spo2: { color: '#2ad4a7', width: 2, dash: [], alpha: 1, marker: 'context' },
  symptoms: { color: '#ff6b6b', width: 2, dash: [], alpha: 0.8, marker: 'area' },
  watch: { color: '#e8b13a', width: 2, dash: [], alpha: 1, marker: 'circle-filled' },
};
/** Altitude axis (Mark, Dec 15): min ALWAYS 0 unless negative data,
 *  then extend below to round 1,000 ft under data. Mirror PWA. */
export function altitudeAxisRange(values: (number | null | undefined)[]):
  { min: number; max: number } {
  const vals = values.filter((v): v is number => v != null && Number.isFinite(v));
  const loData = vals.length ? Math.min(...vals) : 0;
  const hiData = Math.max(10000, ...(vals.length ? vals : [0]));
  const pad = Math.max(500, (hiData - Math.min(0, loData)) * 0.08);
  return { min: loData < 0 ? Math.floor((loData - pad) / 1000) * 1000 : 0,
    max: Math.ceil((hiData + pad) / 1000) * 1000 };
}
/** SpO2 axis: max 100; min 70 (~severe at extreme altitude; scales
 *  81–97 readings well), extends to (dataMin-5) rounded down to 5
 *  when data below 70. Mirror PWA spo2AxisRange. */
export function spo2AxisRange(values: (number | null | undefined)[]):
  { min: number; max: number; ticks: number[]; label: string } {
  const vals = values.filter((v): v is number => v != null && Number.isFinite(v));
  const loData = vals.length ? Math.min(...vals) : 100;
  const min = loData >= 70 ? 70 : Math.max(0, Math.floor((loData - 5) / 5) * 5);
  const ticks = [min];
  for (let v = Math.ceil((min + 1) / 10) * 10; v < 100; v += 10) ticks.push(v);
  ticks.push(100);
  return { min, max: 100, ticks, label: `SpO₂ % (${min}–100)` };
}

/** Smart trim prior-trip DISPLAY (Mark, Dec 15; mirror PWA smartTrimRange):
 *  trim leading/trailing sea-level/zero placeholder days (sleep+max <=300)
 *  and repeated identical sleep==max home-base tails (keep one). Model
 *  still simulates the full series; only display is trimmed. */
export function smartTrimRange(
  days: { sleepFt?: number | null; maxFt?: number | null }[],
): { start: number; end: number; trimmedLeading: number;
     trimmedTrailing: number } {
  const vals = days.map(d => ({ sleep: d.sleepFt ?? null, max: d.maxFt ?? null,
    meaningful: Math.max(d.sleepFt ?? 0, d.maxFt ?? 0) > 300 }));
  let start = vals.findIndex(v => v.meaningful);
  if (start < 0) return { start: 0, end: vals.length,
    trimmedLeading: 0, trimmedTrailing: 0 };
  let end = vals.length;
  while (end > start && !vals[end - 1].meaningful) end--;
  const run = (from: number, dir: number) => { let n = 0; const v = vals[from];
    if (!v || v.sleep == null || v.sleep !== v.max) return 0;
    for (let i = from; i >= start && i < end; i += dir) {
      if (vals[i].sleep !== v.sleep || vals[i].max !== v.max) break; n++; }
    return n; };
  const lead = run(start, 1); if (lead >= 3) start += lead - 1;
  const trail = run(end - 1, -1); if (trail >= 3) end -= trail - 1;
  return { start, end, trimmedLeading: start,
    trimmedTrailing: vals.length - end };
}

/** SA/CA/AA curves for a prior/selected trip, by trip-day index (overlay
 *  against the model). SA/CA are the decision curves; AA secondary.
 *  Display smart-trimmed; simulation runs full series first. */
export function priorTripAaSeries(
  days: [number, number, number][], params: Partial<ModelParams> = {},
): { index: number; sleepFt: number; maxFt: number; aaEffectiveFt: number;
  saFt: number; caFt: number }[] {
  const rows = simulate(days.map(([sleepFt, maxFt, exertion]) =>
    ({ sleepFt, maxFt, exertion: exertion ?? 1, hours: 8 })), params);
  const trim = smartTrimRange(days.map(([sleepFt, maxFt]) =>
    ({ sleepFt, maxFt })));
  return rows.slice(trim.start, trim.end).map((r, j) => {
    const i = trim.start + j;
    return { index: j, sleepFt: days[i][0], maxFt: days[i][1],
      aaEffectiveFt: r.aaEffectiveFt, saFt: r.saFt, caFt: r.caFt }; });
}

/** Nice y-axis ticks (ft) between min and max, ~5 lines. */
export function yTicks(yMinFt: number, yMaxFt: number, target = 5): number[] {
  const span = Math.max(1000, yMaxFt - yMinFt);
  const raw = span / target;
  const step = [1000, 2000, 2500, 5000, 10000].find(s => s >= raw) ?? 10000;
  const ticks: number[] = [];
  for (let v = Math.ceil(yMinFt / step) * step; v <= yMaxFt; v += step) ticks.push(v);
  return ticks;
}

/** Index of the point nearest an x fraction (0..1) across `count` points. */
export function nearestIndex(xFrac: number, count: number): number {
  if (count <= 1) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(xFrac * (count - 1))));
}

/** Emphasis (Mark, Dec 15): SA/CA are the decision curves — thick, default
 *  on, first in legend. AA_effective is least important — thin, faded,
 *  visible by default (toggleable), last. SA = can sleep at; CA = can climb to. */
export const SERIES_EMPHASIS = [
  { key: 'sa', label: 'SA — can sleep at', width: 4, opacity: 1, defaultOn: true },
  { key: 'ca', label: 'CA — can climb to', width: 4, opacity: 1, defaultOn: true },
  { key: 'actualSleep', label: 'Recorded sleep', width: 3, opacity: 1, defaultOn: true },
  { key: 'actualMax', label: 'Recorded highpoint', width: 2.5, opacity: 1, defaultOn: true },
  { key: 'plannedSleep', label: 'Planned sleep', width: 2, opacity: 0.9, defaultOn: true },
  { key: 'plannedMax', label: 'Planned max', width: 1.5, opacity: 0.8, defaultOn: true },
  { key: 'aa', label: 'AA effective (secondary)', width: 1.25, opacity: 0.45, defaultOn: true },
] as const;

/** Day divides (Mark, Dec 15 — like the spreadsheet axis): one entry per
 *  day. Vertical line + axis tick BOTH at day center
 *  (lineIndex === tickIndex === index; boundaryIndex alias). Every day
 *  gets a light divide + minor axis tick; Mondays ('week') and today get a
 *  stronger divide + major tick. Date labels adapt to plot width: daily
 *  when zoomed (past+14 on a wide screen), every 2–3 days mid-range,
 *  weekly/fortnightly Mondays across the whole trip on a phone.
 *  Mirror of dayDivides in the PWA chart.js — keep in sync. */
export interface DayDivide {
  index: number; date: string | null; boundaryIndex: number;
  lineIndex: number; tickIndex: number;
  kind: 'day' | 'week' | 'today'; major: boolean; minorTick: boolean;
  label: string | null; step: number;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayDivides(
  dates: (string | null)[],
  opts: { plotWidth?: number; labelWidth?: number; today?: string } = {},
): DayDivide[] {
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
  const isWeek = parsed.map((p, i) => (p ? p.weekday === 1 : i > 0 && i % 7 === 0));
  const firstWeek = isWeek.indexOf(true);
  let mondayOrdinal = -1;
  return dates.map((date, i) => {
    const p = parsed[i];
    if (isWeek[i]) mondayOrdinal++;
    const isToday = !!date && !!opts.today && date === opts.today;
    let labeled: boolean;
    if (step >= 7) {
      labeled = (isWeek[i] && mondayOrdinal % (step / 7) === 0)
        || (i === 0 && (firstWeek < 0 || firstWeek >= step * 0.7));
    } else {
      labeled = i % step === 0;
    }
    const label = !labeled ? null
      : !p ? `Day ${i + 1}`
      : step === 1 && i > 0 && p.day !== 1 ? String(p.day)
      : `${MONTHS[p.month]} ${p.day}`;
    return { index: i, date: date ?? null,
      boundaryIndex: i, lineIndex: i, tickIndex: i,
      kind: isToday ? 'today' as const : isWeek[i] ? 'week' as const : 'day' as const,
      major: labeled || isWeek[i] || isToday,
      minorTick: true, label, step };
  });
}

/** Feeling subplot (Mark, Dec 15): categories on an aligned subplot
 *  below the altitude graph, same day axis, 1–5 axis (1 best bottom,
 *  5 worst top). Stacked normalized: baseline 1, band (value-1)/
 *  enabledCount, top = 1 + mean excess (≈ composite), stays on 1–5.
 *  Mirror of PWA chart.js feelingSeries — keep in sync. */
export const FEELING_CATEGORIES = [
  { key: 'headache', label: 'Headache', color: '#e6194b' },
  { key: 'nausea', label: 'Nausea / appetite', color: '#f58231' },
  { key: 'dizziness', label: 'Dizziness', color: '#ffe119' },
  { key: 'fatigue', label: 'Fatigue', color: '#3cb44b' },
  { key: 'sleepQuality', label: 'Sleep quality', color: '#4363d8' },
  { key: 'breathlessness', label: 'Breathlessness', color: '#911eb4' },
  { key: 'cough', label: 'Cough', color: '#42d4f4' },
  { key: 'mood', label: 'Mood / overall', color: '#f032e6' },
  { key: 'exertion', label: 'Exertion', color: '#a9a9a9' },
] as const;
export type FeelingMode = 'stacked' | 'individual';
export const FEELING_CONTEXT_OFFSET: Record<string, number> =
  { morning: -0.25, midday: 0, evening: 0.25 };
export interface FeelingPoint {
  index: number; date: string; context: string; xIndex: number;
  values: Record<string, number | null>;
  stack: { key: string; color: string; value: number | null;
    base: number; top: number }[];
  stackTop: number; composite: number | null;
}
export function feelingSeries(
  checkins: { date: string | null; context: string;
    answers?: Record<string, number>; composite?: number | null }[],
  dates: (string | null)[],
  opts: { mode?: FeelingMode; categories?: Record<string, boolean> } = {},
): { mode: FeelingMode;
     categories: typeof FEELING_CATEGORIES[number][];
     points: FeelingPoint[] } {
  const enabled = FEELING_CATEGORIES.filter(c => opts.categories?.[c.key] !== false);
  const dateIndex = new Map(dates.map((d, i) => [d, i]));
  const points = checkins
    .filter(c => c.date && dateIndex.has(c.date))
    .sort((a, b) => String(a.date).localeCompare(String(b.date))
      || (FEELING_CONTEXT_OFFSET[a.context] ?? 0)
       - (FEELING_CONTEXT_OFFSET[b.context] ?? 0))
    .map(c => {
      const values: Record<string, number | null> = {};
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
      const index = dateIndex.get(c.date) as number;
      return { index, date: c.date as string, context: c.context,
        xIndex: index + (FEELING_CONTEXT_OFFSET[c.context] ?? 0),
        values, stack, stackTop: base, composite: c.composite ?? null };
    });
  return { mode: opts.mode === 'individual' ? 'individual' : 'stacked',
    categories: [...enabled], points };
}


/** Blood-oxygen panel (Mark, Dec 15): own stacked panel, same day axis;
 *  points+line, PI<3 hollow suspect, context marker shapes. Mirror PWA. */
export const SPO2_CONTEXT_MARKERS = [
  { match: /morning|wake/i, shape: 'circle', label: 'morning' },
  { match: /midday|noon|afternoon/i, shape: 'diamond', label: 'midday' },
  { match: /evening|bed|night|sleep/i, shape: 'square', label: 'evening' },
  { match: /hike|post|high|summit|exert/i, shape: 'triangle', label: 'post-hike/highpoint' },
] as const;
export type Spo2Shape = 'circle' | 'diamond' | 'square' | 'triangle' | 'cross';
export function spo2MarkerFor(entry: { context?: string | null;
  contextCategory?: string | null }): { shape: Spo2Shape; label: string } {
  const t = `${entry.contextCategory || ''} ${entry.context || ''}`;
  const m = SPO2_CONTEXT_MARKERS.find(x => x.match.test(t));
  return m ? { shape: m.shape, label: m.label } : { shape: 'cross', label: 'other' };
}
export interface Spo2Point {
  kind: 'spo2'; index: number; date: string; xIndex: number; spo2: number;
  pi: number | null; hr: number | null; suspect: boolean;
  piQuality: 'good' | 'suspect' | 'unknown';
  shape: Spo2Shape; contextLabel: string; context: string;
}
export function spo2Series(
  entries: { timestamp: string; spo2?: number | null; pi?: number | null;
    hr?: number | null; context?: string | null;
    contextCategory?: string | null }[],
  dates: (string | null)[],
): { points: Spo2Point[]; range: ReturnType<typeof spo2AxisRange> } {
  const dateIndex = new Map(dates.map((d, i) => [d, i]));
  const points = (entries || [])
    .filter(e => e.spo2 != null && dateIndex.has(String(e.timestamp || '').slice(0, 10)))
    .map(e => {
      const date = String(e.timestamp).slice(0, 10);
      const index = dateIndex.get(date) as number;
      const hm = /T(\d{2}):(\d{2})/.exec(String(e.timestamp || ''));
      const marker = spo2MarkerFor(e);
      const offset = hm
        ? Math.max(-0.45, Math.min(0.45, ((+hm[1] + +hm[2] / 60) - 12) / 24))
        : (FEELING_CONTEXT_OFFSET[marker.label] ?? 0);
      const suspect = e.pi != null && e.pi < 3;
      return { kind: 'spo2' as const, index, date, xIndex: index + offset,
        spo2: e.spo2 as number,
        pi: e.pi ?? null, hr: e.hr ?? null, suspect,
        piQuality: e.pi == null ? 'unknown' as const
          : suspect ? 'suspect' as const : 'good' as const,
        shape: suspect ? 'cross' as const : marker.shape,
        contextLabel: marker.label,
        context: e.contextCategory || e.context || '' };
    })
    .sort((a, b) => a.xIndex - b.xIndex);
  return { points, range: spo2AxisRange(points.map(pt => pt.spo2)) };
}


/** SpO2 point detail (tap tooltip/readout): SpO2+pulse+PI+time/context. */
export function spo2PointDetail(pt: Spo2Point & { timestamp?: string;
  symptoms?: string; notes?: string }): { title: string; lines: string[] } {
  const t = String(pt.timestamp || '').slice(11, 16);
  const lines = [`SpO₂ ${pt.spo2}% · pulse HR ${pt.hr ?? '–'} bpm · PI ${pt.pi ?? '–'}%${pt.suspect ? ' (suspect)' : ''}`];
  if (t || pt.contextLabel) lines.push(`${t ? t + ' · ' : ''}${pt.context || pt.contextLabel}`);
  if (pt.symptoms) lines.push(`Symptoms: ${pt.symptoms}`);
  if (pt.notes) lines.push(`Note: ${pt.notes}`);
  return { title: `${pt.date} · blood oxygen`, lines };
}
export interface WatchPoint { index: number; date: string;
  overnightHrvMs: number | null; overnightRestingHrBpm: number | null;
  source: string }
/** Overnight HRV/resting HR from check-ins (+entries), blank until data. */
export function watchSeries(
  checkins: { date: string | null; context?: string;
    overnightHrvMs?: number | null; overnightRestingHrBpm?: number | null }[],
  entries: { timestamp: string; overnightHrvMs?: number | null;
    overnightRestingHrBpm?: number | null }[],
  dates: (string | null)[],
): { points: WatchPoint[]; hrvRange: { min: number; max: number };
     rhrRange: { min: number; max: number } } {
  const dateIndex = new Map(dates.map((d, i) => [d, i]));
  const byDate = new Map<string, WatchPoint>();
  const put = (date: string, hrv: number | null | undefined,
    rhr: number | null | undefined, source: string) => {
    if (!dateIndex.has(date) || (hrv == null && rhr == null)) return;
    const prev = byDate.get(date) || { date, index: dateIndex.get(date) as number,
      overnightHrvMs: null, overnightRestingHrBpm: null, source: '' };
    if (hrv != null) prev.overnightHrvMs = hrv;
    if (rhr != null) prev.overnightRestingHrBpm = rhr;
    prev.source = source; byDate.set(date, prev);
  };
  for (const e of entries || []) put(String(e.timestamp || '').slice(0, 10),
    e.overnightHrvMs, e.overnightRestingHrBpm, 'log entry');
  for (const c of checkins || []) if (c.date) put(c.date, c.overnightHrvMs,
    c.overnightRestingHrBpm, `${c.context || 'morning'} check-in`);
  const points = [...byDate.values()].sort((a, b) => a.index - b.index);
  const rangeFor = (vals: (number | null)[], fb: { min: number; max: number }) => {
    const v = vals.filter((x): x is number => x != null && Number.isFinite(x));
    if (!v.length) return fb;
    const pad = Math.max(5, (Math.max(...v) - Math.min(...v)) * 0.25);
    const lo = Math.max(0, Math.floor((Math.min(...v) - pad) / 5) * 5);
    let hi = Math.ceil((Math.max(...v) + pad) / 5) * 5;
    if (hi - lo < 10) hi = lo + 10;
    return { min: lo, max: hi };
  };
  return { points,
    hrvRange: rangeFor(points.map(p => p.overnightHrvMs), { min: 0, max: 100 }),
    rhrRange: rangeFor(points.map(p => p.overnightRestingHrBpm), { min: 40, max: 100 }) };
}
export function watchPointDetail(pt: WatchPoint): { title: string; lines: string[] } {
  return { title: `${pt.date} · overnight watch`,
    lines: [`HRV ${pt.overnightHrvMs ?? '–'} ms · resting HR ${pt.overnightRestingHrBpm ?? '–'} bpm`,
      `Source: ${pt.source || 'manual'}`] };
}

/** Combined blood panel mirror PWA: SpO2 left, HR+HRV right axes. */
export function combinedBloodSeries(
  entries: Parameters<typeof spo2Series>[0],
  checkins: Parameters<typeof watchSeries>[0],
  dates: (string | null)[],
) {
  const spo2 = spo2Series(entries, dates);
  const watch = watchSeries(checkins,
    entries as Parameters<typeof watchSeries>[1], dates);
  const hrVals = [...spo2.points.map(p => p.hr),
    ...watch.points.map(p => p.overnightRestingHrBpm)]
    .filter((v): v is number => v != null && Number.isFinite(v));
  const rangeFor = (vals: number[], fb: { min: number; max: number }) => {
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
export type BloodPoint =
  | Spo2Point
  | (Spo2Point & { kind: 'pulse-hr' })
  | (WatchPoint & { kind: 'resting-hr' | 'hrv' });
export function bloodPointDetail(pt: BloodPoint):
  { title: string; lines: string[] } {
  if (pt.kind === 'spo2') return spo2PointDetail(pt);
  if (pt.kind === 'pulse-hr') return { title: `${pt.date} · pulse HR`,
    lines: [`Pulse HR ${pt.hr} bpm · SpO₂ ${pt.spo2}% · PI ${pt.pi ?? '–'}%${pt.suspect ? ' (suspect, PI < 3%)' : ''}`] };
  if (pt.kind === 'resting-hr') return { title: `${pt.date} · resting HR`,
    lines: [`Overnight resting HR ${pt.overnightRestingHrBpm} bpm`,
      `HRV ${pt.overnightHrvMs ?? '–'} ms · Source: ${pt.source || 'manual'}`] };
  return { title: `${pt.date} · HRV`,
    lines: [`Overnight HRV ${pt.overnightHrvMs} ms`,
      `Resting HR ${pt.overnightRestingHrBpm ?? '–'} bpm · Source: ${pt.source || 'manual'}`] };
}

/** Chart formatting (Mark, Dec 15 layout):
 *  - planned nodes: stroke only, NO fill (recorded filled, assumed half);
 *  - past line heavier, future/projected line lighter + grayscale;
 *  - vertical today line with the axis date highlighted;
 *  - left/right axis legends at the top of the chart.
 *  Pure style decisions here; Graph.tsx applies them to Views. */
export function nodeFill(kind: NodeKind): 'filled' | 'none' | 'half' {
  return kind === 'recorded' ? 'filled' : kind === 'planned' ? 'none' : 'half';
}
export interface PhaseLineStyle { width: number; opacity: number; grayscale: boolean }
/** Segment style by phase for a base (past) width: past keeps full width/
 *  opacity/color; future is ~55% width, faded, and grayscale. The screen
 *  supplies the gray shade (SA lighter than CA so they stay separable). */
export function phaseLineStyle(phase: GraphPhase, baseWidth: number): PhaseLineStyle {
  return phase === 'past'
    ? { width: baseWidth, opacity: 1, grayscale: false }
    : { width: Math.max(1, baseWidth * 0.55), opacity: 0.75, grayscale: true };
}
export const FUTURE_GRAY = { sa: '#c3ced4', ca: '#7e939e', planned: '#8fa3ad',
  aa: '#9db0ba' } as const;
/** Top-of-chart axis legends: altitude on the left axis; SpO2 (the only
 *  right-axis series) on the right when its layer is on, else null. */
export function axisLegends(units: UnitSystem, spo2On: boolean,
  spo2Range?: { label: string } | null):
  { left: string; right: string | null } {
  return { left: `Altitude (${units === 'si' ? 'm' : 'ft'})`,
    right: spo2On ? (spo2Range?.label ?? 'SpO₂ % (70–100)') : null };
}
/** X-axis date label to highlight for the today line: today's index when
 *  in range (label forced even if the adaptive step would skip it). */
export function todayAxisIndex(dates: (string | null)[], today: string): number {
  return dates.indexOf(today);
}

/** Display window (Mark, Dec 15): the chart starts at trip start
 *  (Dec 11); pre-trip baseline days (Dec 1–10 home) feed the model
 *  computation in buildGraphSeries but are NOT displayed, and there is
 *  no pre-trip toggle/UI. Points keep their original index (node
 *  identity); undated points are kept. */
export function displayPoints(points: GraphPoint[], fromDate: string): GraphPoint[] {
  return points.filter(p => !p.date || p.date >= fromDate);
}
