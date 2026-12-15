// Graph series builder — pure, tested. One point per trip day with every
// series the Graph tab draws:
//   recorded actual sleep/highpoint history, planned sleep/max,
//   and AA_effective/SA/CA curves split into "assumed past" (model run on
//   recorded actuals where logged, planned where a past day has no actual)
//   and "projected future" (planned days continuing the SAME simulation,
//   so the projection carries the state the recorded trend produced).
import { simulate, type ModelParams } from './model.ts';
import type { MergedDay } from './trips.ts';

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
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 10000;
  const pad = Math.max(500, (hi - lo) * 0.08);
  return {
    points,
    todayIndex: points.findIndex(p => p.isToday),
    yMinFt: Math.max(0, Math.floor((lo - pad) / 1000) * 1000),
    yMaxFt: Math.ceil((hi + pad) / 1000) * 1000,
  };
}

/** Shared layer set (Mark, Dec 15) — same keys/defaults as PWA chart.js
 *  LAYERS; persisted in kv by Graph.tsx. */
export const LAYERS = [
  { key: 'sa', label: 'SA — can sleep at', defaultOn: true },
  { key: 'ca', label: 'CA — can climb to', defaultOn: true },
  { key: 'sleep', label: 'Recorded sleep', defaultOn: true },
  { key: 'highpoint', label: 'Recorded highpoint', defaultOn: true },
  { key: 'planned', label: 'Planned (incl. original SA/CA faint)', defaultOn: true },
  { key: 'aa', label: 'AA effective (secondary)', defaultOn: false },
  { key: 'spo2', label: 'SpO2', defaultOn: true },
  { key: 'symptoms', label: 'Feeling composite', defaultOn: true },
] as const;
export type LayerKey = typeof LAYERS[number]['key'];
export type Layers = Record<LayerKey, boolean>;
export function normalizeLayers(raw: unknown): Layers {
  const r = (raw && typeof raw === 'object') ? raw as Record<string, unknown> : {};
  return Object.fromEntries(LAYERS.map(l =>
    [l.key, typeof r[l.key] === 'boolean' ? r[l.key] : l.defaultOn])) as Layers;
}

/** SA/CA/AA curves for a prior/selected trip, by trip-day index (overlay
 *  against the model). SA/CA are the decision curves; AA secondary. */
export function priorTripAaSeries(
  days: [number, number, number][], params: Partial<ModelParams> = {},
): { index: number; sleepFt: number; maxFt: number; aaEffectiveFt: number;
  saFt: number; caFt: number }[] {
  const rows = simulate(days.map(([sleepFt, maxFt, exertion]) =>
    ({ sleepFt, maxFt, exertion: exertion ?? 1, hours: 8 })), params);
  return rows.map((r, i) => ({ index: i, sleepFt: days[i][0],
    maxFt: days[i][1], aaEffectiveFt: r.aaEffectiveFt,
    saFt: r.saFt, caFt: r.caFt }));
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
 *  default off, last. SA = altitude you can sleep at; CA = can climb to. */
export const SERIES_EMPHASIS = [
  { key: 'sa', label: 'SA — can sleep at', width: 4, opacity: 1, defaultOn: true },
  { key: 'ca', label: 'CA — can climb to', width: 4, opacity: 1, defaultOn: true },
  { key: 'actualSleep', label: 'Recorded sleep', width: 3, opacity: 1, defaultOn: true },
  { key: 'actualMax', label: 'Recorded highpoint', width: 2.5, opacity: 1, defaultOn: true },
  { key: 'plannedSleep', label: 'Planned sleep', width: 2, opacity: 0.9, defaultOn: true },
  { key: 'plannedMax', label: 'Planned max', width: 1.5, opacity: 0.8, defaultOn: true },
  { key: 'aa', label: 'AA effective (secondary)', width: 1.25, opacity: 0.45, defaultOn: false },
] as const;

/** Day divides (Mark, Dec 15 — like the spreadsheet axis): one entry per
 *  day. `boundaryIndex` is where the vertical divide before that day sits,
 *  in point-index coordinates (i - 0.5; null for the first day). Every day
 *  gets a light divide + minor axis tick; Mondays ('week') and today get a
 *  stronger divide + major tick. Date labels adapt to plot width: daily
 *  when zoomed (past+14 on a wide screen), every 2–3 days mid-range,
 *  weekly/fortnightly Mondays across the whole trip on a phone.
 *  Mirror of dayDivides in the PWA chart.js — keep in sync. */
export interface DayDivide {
  index: number; date: string | null; boundaryIndex: number | null;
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
      boundaryIndex: i === 0 ? null : i - 0.5,
      kind: isToday ? 'today' as const : isWeek[i] ? 'week' as const : 'day' as const,
      major: labeled || isWeek[i] || isToday,
      minorTick: true, label, step };
  });
}
