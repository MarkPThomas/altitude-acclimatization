// @ts-check
/**
 * @typedef {Record<string, any> & {id: string, tripId: string|null,
 *   kind: string, date: string|null, dayIndex: number|null, label: string,
 *   activity: string, sleepFt: number|null, maxFt: number|null,
 *   exertion: number, hours: number, source: string, notes: string,
 *   activityId: string|null, entryIds: string[]}} TripDay
 * @typedef {Record<string, any> & {id: string, name: string, kind: string,
 *   startDate: string|null, endDate: string|null, source: string,
 *   notes: string}} Trip
 * @typedef {{key: string, date: string|null, dayIndex: number|null,
 *   label: string, planned: TripDay|null, actual: TripDay|null, index: number,
 *   plannedSleepFt: number|null, plannedMaxFt: number|null,
 *   actualSleepFt: number|null, actualMaxFt: number|null,
 *   sleepFt: number|null, maxFt: number|null, exertion: number, hours: number,
 *   source: string|null, hasActual: boolean}} MergedDay
 * @typedef {import('./importers.js').ActivitySummary} ActivitySummary
 * @typedef {import('./store.js').Spo2Entry} Spo2Entry
 * @typedef {{app?: string, version?: number, exportedAt?: string,
 *   entries: Spo2Entry[], trips: Trip[], days: TripDay[],
 *   activities: ActivitySummary[], checkins: any[],
 *   promptTimes: Record<string, string>|null}} ExportBundle
 */
// Trips: prior profiles (viewable), current planned trip, and actual-as-it-plays-out
// per-day log. Pure functions; storage lives in store.js, UI in app.js.
// Day record: {id, tripId, kind:'planned'|'actual'|'prior', date:'YYYY-MM-DD'|null,
//   dayIndex?, label, activity?, sleepFt, maxFt, exertion?, hours?,
//   source:'manual'|'garmin'|'phone'|string, notes, activityId?, entryIds?[]}
import { simulate } from './model.js';
import { newId } from './store.js';

const num = v => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
/** @param {Record<string, any>} raw @returns {TripDay} */
export function normalizeDay(raw) {
  return { ...raw, id: raw.id || newId(), tripId: raw.tripId || null,
    kind: raw.kind || 'actual', date: raw.date || null,
    dayIndex: num(raw.dayIndex), label: raw.label || '', activity: raw.activity || '',
    sleepFt: num(raw.sleepFt), maxFt: num(raw.maxFt),
    exertion: num(raw.exertion) ?? 1, hours: num(raw.hours) ?? 8,
    source: raw.source || 'manual', notes: raw.notes || '',
    activityId: raw.activityId || null, entryIds: raw.entryIds || [] };
}
/** @param {Record<string, any>} raw @returns {Trip} */
export function normalizeTrip(raw) {
  return { ...raw, id: raw.id || newId(), name: raw.name || 'Untitled trip',
    kind: raw.kind || 'current-planned', startDate: raw.startDate || null,
    endDate: raw.endDate || null, source: raw.source || '', notes: raw.notes || '' };
}
/** Merge planned + actual days (same trip) by date (falling back to dayIndex).
 *  Effective sleep/max = actual when logged, else planned — this is the series the
 *  model should run on as the trip plays out. Planned series is kept untouched. */
/** @param {TripDay[]} [planned] @param {TripDay[]} [actual]
 *  @returns {MergedDay[]} */
export function mergePlannedActual(planned = [], actual = []) {
  const key = d => d.date || `day-${d.dayIndex}`;
  const byKey = new Map();
  for (const d of planned) byKey.set(key(d), { key: key(d), date: d.date || null,
    dayIndex: d.dayIndex ?? null, label: d.label || '', planned: d, actual: null });
  for (const d of actual) {
    const k = key(d);
    if (!byKey.has(k)) byKey.set(k, { key: k, date: d.date || null,
      dayIndex: d.dayIndex ?? null, label: d.label || '', planned: null, actual: null });
    byKey.get(k).actual = d;
    if (d.label) byKey.get(k).label = d.label;
  }
  const rows = [...byKey.values()].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || '')) ||
    (a.dayIndex ?? 0) - (b.dayIndex ?? 0));
  return rows.map((r, i) => {
    const eff = r.actual || r.planned;
    return { ...r, index: i,
      plannedSleepFt: r.planned?.sleepFt ?? null, plannedMaxFt: r.planned?.maxFt ?? null,
      actualSleepFt: r.actual?.sleepFt ?? null, actualMaxFt: r.actual?.maxFt ?? null,
      sleepFt: eff?.sleepFt ?? null, maxFt: eff?.maxFt ?? eff?.sleepFt ?? null,
      exertion: eff?.exertion ?? 1, hours: eff?.hours ?? 8,
      source: r.actual?.source || (r.planned ? 'planned' : null),
      hasActual: !!r.actual };
  });
}
/** Model rows for a merged/planned/prior day list. Days without sleepFt are skipped
 *  for the model but their index is preserved via `dayIndexOut` mapping. */
/** @param {Array<TripDay|MergedDay>} days
 *  @param {Partial<import('./model.js').ModelParams>} [params]
 *  @returns {Array<import('./model.js').ModelRow & {date: string|null,
 *    label: string, sourceDay: TripDay|MergedDay}>} */
export function modelForDays(days, params = {}) {
  const usable = days.filter(d => d.sleepFt != null);
  const rows = simulate(usable.map(d => ({ sleepFt: d.sleepFt,
    maxFt: d.maxFt ?? d.sleepFt, exertion: d.exertion ?? 1, hours: d.hours ?? 8 })), params);
  return rows.map((r, i) => ({ ...r, date: usable[i].date || null,
    label: usable[i].label || '', sourceDay: usable[i] }));
}
/** SpO2 entries belonging to a calendar date (timestamp or datetimeLabel prefix). */
/** @param {Spo2Entry[]} entries @param {string|null} date
 *  @returns {Spo2Entry[]} */
export function entriesForDate(entries, date) {
  if (!date) return [];
  return entries.filter(e => String(e.timestamp || e.datetimeLabel || '').startsWith(date));
}
/** @param {TripDay[]} days @param {Spo2Entry[]} entries */
export function linkEntries(days, entries) {
  return days.map(d => ({ ...d, linkedEntries: entriesForDate(entries, d.date) }));
}
/** Turn an imported activity summary into an actual-day update: raises maxFt to the
 *  activity max (never lowers a manually logged higher max), keeps sleepFt manual. */
/** @param {TripDay|null|undefined} day
 *  @param {ActivitySummary|null|undefined} activity @returns {TripDay} */
export function applyActivityToDay(day, activity) {
  const maxFt = Math.max(day?.maxFt ?? -Infinity, activity?.maxFt ?? -Infinity);
  return normalizeDay({ ...(day || {}), kind: 'actual',
    date: day?.date || activity?.date || null,
    maxFt: Number.isFinite(maxFt) ? maxFt : null,
    source: 'garmin', activityId: activity?.id || day?.activityId || null,
    notes: [day?.notes, activity ? `Garmin: ${activity.name || activity.format} ` +
      `max ${activity.maxFt != null ? Math.round(activity.maxFt) + ' ft' : '?'}, ` +
      `${activity.durationMin != null ? Math.round(activity.durationMin) + ' min' : '?'}` : '']
      .filter(Boolean).join(' · ') });
}
/** @param {Trip} trip @param {TripDay[]} [planned]
 *  @param {TripDay[]} [actual] */
export function tripSummary(trip, planned = [], actual = []) {
  const merged = mergePlannedActual(planned, actual);
  const sleeps = merged.map(r => r.sleepFt).filter(v => v != null);
  const maxes = merged.map(r => r.maxFt).filter(v => v != null);
  return { id: trip.id, name: trip.name, kind: trip.kind, days: merged.length,
    actualDays: merged.filter(r => r.hasActual).length,
    maxSleepFt: sleeps.length ? Math.max(...sleeps) : null,
    maxFt: maxes.length ? Math.max(...maxes) : null,
    startDate: trip.startDate, endDate: trip.endDate, source: trip.source };
}
/** Whole-app export bundle (v3: + checkins, promptTimes). Import accepts v3,
 *  v2 (no check-ins), a bare entries array, or CSV (entries or check-ins). */
/** @param {{entries?: Spo2Entry[], trips?: Trip[], days?: TripDay[],
 *    activities?: ActivitySummary[], checkins?: any[],
 *    promptTimes?: Record<string, string>|null}} bundle
 *  @returns {ExportBundle} */
export function exportBundle({ entries = [], trips = [], days = [], activities = [],
                               checkins = [], promptTimes = null }) {
  return { app: 'altitude-app', version: 3, exportedAt: new Date().toISOString(),
    entries, trips, days, activities, checkins, promptTimes };
}
/** @param {string|any} json @returns {ExportBundle} */
export function parseBundle(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (Array.isArray(data))
    return { entries: data, trips: [], days: [], activities: [], checkins: [], promptTimes: null };
  if (data && data.app === 'altitude-app')
    return { entries: data.entries || [], trips: data.trips || [],
             days: data.days || [], activities: data.activities || [],
             checkins: data.checkins || [], promptTimes: data.promptTimes || null };
  throw new Error('Unrecognized import file (expected altitude-app bundle or entries array)');
}

/** Warped current-trip simulation (Mark, Dec 15): the trip starts as the
 *  plan; each day up to today, logged actual stats replace the planned
 *  stats (fieldwise — a Garmin actual max keeps planned sleep), future
 *  days stay planned, and ONE continuous simulation carries the state, so
 *  actuals warp the whole future SA/CA curve. `plannedModel` is the
 *  original plan-only curve, kept for faint comparison. Undated days
 *  (prior trips) count as past. */
/** @param {MergedDay[]} merged @param {string} today YYYY-MM-DD
 *  @param {Partial<import('./model.js').ModelParams>} [params] */
export function warpedTripModel(merged, today, params = {}) {
  const inputs = merged.map(d => {
    const past = !d.date || d.date <= today;
    const sleepFt = past ? (d.actualSleepFt ?? d.plannedSleepFt)
      : (d.plannedSleepFt ?? d.actualSleepFt);
    const maxFt = past ? (d.actualMaxFt ?? d.plannedMaxFt ?? sleepFt)
      : (d.plannedMaxFt ?? d.actualMaxFt ?? sleepFt);
    return { date: d.date, label: d.label, sleepFt, maxFt,
      exertion: d.exertion ?? 1, hours: d.hours ?? 8,
      warped: past && d.hasActual };
  });
  const plannedInputs = merged.map(d => ({ date: d.date, label: d.label,
    sleepFt: d.plannedSleepFt ?? d.actualSleepFt,
    maxFt: d.plannedMaxFt ?? d.actualMaxFt ?? d.plannedSleepFt ?? d.actualSleepFt,
    exertion: d.exertion ?? 1, hours: d.hours ?? 8 }));
  const run = list => {
    const usable = list.filter(d => d.sleepFt != null);
    const rows = simulate(usable.map(d => ({ sleepFt: d.sleepFt,
      maxFt: d.maxFt ?? d.sleepFt, exertion: d.exertion, hours: d.hours })), params);
    return rows.map((r, i) => ({ ...r, date: usable[i].date || null,
      label: usable[i].label || '' }));
  };
  return { inputs, warpedModel: run(inputs), plannedModel: run(plannedInputs) };
}
