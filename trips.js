// @ts-check
/**
 * @typedef {Record<string, any> & {id: string, tripId: string|null,
 *   kind: string, date: string|null, dayIndex: number|null, label: string,
 *   campLabel: string, highpointLabel: string,
 *   campLabelSource: string, highpointLabelSource: string,
 *   activity: string, sleepFt: number|null, maxFt: number|null,
 *   hours: number, source: string, notes: string,
 *   activityId: string|null, entryIds: string[]}} TripDay
 * @typedef {Record<string, any> & {id: string, name: string, kind: string,
 *   startDate: string|null, endDate: string|null, source: string,
 *   notes: string}} Trip
 * @typedef {{key: string, date: string|null, dayIndex: number|null,
 *   label: string, campLabel: string, highpointLabel: string,
 *   campLabelSource: string, highpointLabelSource: string,
 *   planned: TripDay|null, actual: TripDay|null, index: number,
 *   plannedSleepFt: number|null, plannedMaxFt: number|null,
 *   actualSleepFt: number|null, actualMaxFt: number|null,
 *   instanceSleepFt: number|null, instanceMaxFt: number|null,
 *   sleepFt: number|null, maxFt: number|null, hours: number,
 *   source: string|null, hasActual: boolean}} MergedDay
 * @typedef {import('./importers.js').ActivitySummary} ActivitySummary
 * @typedef {import('./store.js').Spo2Entry} Spo2Entry
 * @typedef {{app?: string, version?: number, exportedAt?: string,
 *   entries: Spo2Entry[], trips: Trip[], days: TripDay[],
 *   activities: ActivitySummary[], checkins: any[],
 *   promptTimes: Record<string, string>|null}} ExportBundle
 */
// Trip lifecycle (Mark, Dec 17): Planned trips live in Trip Viewer and
// carry NO date in the name. Starting one copies it into a distinct
// Current Trip (dated name, basedOnTripId) whose copy is updated day by
// day with actuals; the planned original is never modified. Finishing
// turns that copy into a Completed trip (dated name), back in the Viewer.
// Current trips never appear in the Viewer, and neither does a planned
// original once its current/completed copy exists — one visible entry
// per trip, not planned + copy duplicates (Mark, Dec 17). The California
// 14ers entry is a simulation of summer weekend cycles, not a planned
// trip, and carries no kind label in the UI. Pure functions; storage
// in store.js, UI in app.js.
// Day record: {id, tripId, kind:'planned'|'actual'|'prior', date:'YYYY-MM-DD'|null,
//   dayIndex?, label (= campLabel, legacy), campLabel, highpointLabel,
 //   campLabelSource/highpointLabelSource: 'spreadsheet' (validated) |
 //   'inferred' (assumed) | 'manual' | 'planned', activity?, sleepFt, maxFt, hours?,
//   source:'manual'|'garmin'|'phone'|string, notes, activityId?, entryIds?[]}
import { simulate } from './model.js';
import { newId } from './store.js';

const num = v => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
/** @param {Record<string, any>} raw @returns {TripDay} */
export function normalizeDay(raw) {
  const { exertion: _droppedExertion, ...rest } = raw; // removed Dec 17
  const campLabel = raw.campLabel ?? raw.label ?? '';
  return { ...rest, id: raw.id || newId(), tripId: raw.tripId || null,
    kind: raw.kind || 'actual', date: raw.date || null,
    dayIndex: num(raw.dayIndex), label: campLabel, campLabel,
    highpointLabel: raw.highpointLabel || '',
    campLabelSource: raw.campLabelSource || (campLabel ? 'manual' : ''),
    highpointLabelSource: raw.highpointLabelSource
      || (raw.highpointLabel ? 'manual' : ''),
    activity: raw.activity || '',
    sleepFt: num(raw.sleepFt), maxFt: num(raw.maxFt),
    hours: num(raw.hours) ?? 8,
    source: raw.source || 'manual', notes: raw.notes || '',
    activityId: raw.activityId || null, entryIds: raw.entryIds || [] };
}
/** @param {Record<string, any>} raw @returns {Trip} */
export function normalizeTrip(raw) {
  return { ...raw, id: raw.id || newId(), name: raw.name || 'Untitled trip',
    kind: normalizeTripKind(raw.kind),
    startDate: raw.startDate || null,
    endDate: raw.endDate || null, source: raw.source || '', notes: raw.notes || '' };
}
/** Legacy kinds fold into planned/current/completed. */
export function normalizeTripKind(kind) {
  if (kind === 'current' || kind === 'current-planned') return 'current';
  if (kind === 'completed' || kind === 'complete' || kind === 'done') return 'completed';
  if (kind === 'simulation') return 'simulation';
  return 'planned'; // planned, prior profiles, builder trips
}
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_RE = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
/** Planned-trip name: no date. Strips month/year ranges and bare years. */
export function plannedTripName(name) {
  let n = String(name || 'Untitled trip')
    .replace(/\s*\(workbook[^)]*\)/gi, '')
    .replace(/\s+\d{4}-\d{2}-\d{2}\b/g, '')
    .replace(new RegExp(`\\b${MONTH_RE}\\.?\\s+\\d{4}\\s*[\u2013\u2014-]\\s*(?:${MONTH_RE}\\.?\\s+)?\\d{4}\\b`, 'gi'), '')
    .replace(new RegExp(`\\b${MONTH_RE}\\.?\\s+\\d{4}\\b`, 'gi'), '')
    .replace(/\b(?:19|20)\d{2}\s*[\u2013\u2014-]\s*(?:(?:19|20)\d{2}|\d{2})\b/g, '')
    .replace(/\b(?:19|20)\d{2}\b/g, '')
    .replace(/\s{2,}/g, ' ').replace(/\s+([,)])/g, '$1').trim();
  return n || 'Untitled trip';
}
const monthYear = d => d ? `${MONTHS[+d.slice(5,7)-1]} ${d.slice(0,4)}` : null;
/** Dated name for current/completed copies, date before any parenthetical. */
export function datedTripName(name, startDate, endDate) {
  const base = plannedTripName(name);
  const a = monthYear(startDate), b = monthYear(endDate || startDate);
  const when = a ? (b && b !== a ? `${a}\u2013${b}` : a) : null;
  if (!when) return base;
  const i = base.indexOf(' (');
  return i > 0 ? `${base.slice(0,i)} ${when}${base.slice(i)}` : `${base} ${when}`;
}
/** Viewer = fully planned (undated) + fully completed (dated). Never current. */
export function viewerTrips(trips = [], currentTripId = null) {
  const copied = new Set(trips.map(t => t.basedOnTripId).filter(Boolean));
  return trips.filter(t => t.id !== currentTripId
    && normalizeTripKind(t.kind) !== 'current'
    && !(normalizeTripKind(t.kind) === 'planned' && copied.has(t.id)));
}
/** Selector list across kinds with the same dedupe: a planned original
 *  whose current/completed copy exists is not listed again. */
export function selectorTrips(trips = []) {
  const copied = new Set(trips.map(t => t.basedOnTripId).filter(Boolean));
  return trips.filter(t => !(normalizeTripKind(t.kind) === 'planned' && copied.has(t.id)));
}
export function currentTrips(trips = []) {
  return trips.filter(t => normalizeTripKind(t.kind) === 'current');
}
/** Start a planned (or completed, to repeat) trip: distinct dated copy.
 *  Planned/prior days are copied (new ids); actuals start empty and
 *  update the copy as days pass. Original untouched. */
export function startCurrentTrip(source, sourceDays = [], opts = {}) {
  const startDate = opts.startDate || source.startDate
    || sourceDays.map(d => d.date).filter(Boolean).sort()[0] || null;
  const endDate = opts.endDate || source.endDate
    || sourceDays.map(d => d.date).filter(Boolean).sort().at(-1) || null;
  const trip = normalizeTrip({ ...source, id: opts.id || newId(), kind: 'current',
    basedOnTripId: source.id, startDate, endDate,
    name: datedTripName(source.name, startDate, endDate) });
  const days = sourceDays.filter(d => d.kind !== 'actual').map(d => normalizeDay({
    ...d, id: newId(), tripId: trip.id, kind: 'planned', basedOnDayId: d.id }));
  return { trip, days };
}
/** Finish the current copy: it becomes the completed, dated trip.
 *  Completing truncates at today (Mark, Dec 17): actuals through today
 *  are preserved, future planned days are removed — an early ending
 *  does not keep the un-walked remainder of the plan. Completing after
 *  the planned end keeps the planned end (no extension).
 *  Returns { trip, days: kept, removedDays } for the caller to persist. */
export function completeTrip(trip, tripDays = [], today = null) {
  const dates = tripDays.map(d => d.date).filter(Boolean).sort();
  const startDate = trip.startDate || dates[0] || null;
  const plannedEnd = trip.endDate || dates.at(-1) || startDate;
  let endDate = plannedEnd;
  if (today && (!endDate || today < endDate)) endDate = today;
  if (startDate && endDate && endDate < startDate) endDate = startDate;
  const keep = d => !d.date || !endDate || d.date <= endDate;
  const days = tripDays.filter(keep);
  const removedDays = tripDays.filter(d => !keep(d));
  const done = { ...trip, kind: 'completed', startDate, endDate,
    name: datedTripName(trip.name, startDate, endDate) };
  // Seed records can carry embedded day lists; truncate those too.
  if (Array.isArray(done.plannedDays)) done.plannedDays = done.plannedDays.filter(keep);
  if (Array.isArray(done.actualDays)) done.actualDays = done.actualDays.filter(keep);
  return { trip: normalizeTrip(done), days, removedDays };
}
/** Seed trips that are actual itineraries, not plans (Mark Dec 17):
 *  id -> chart start date. Suffix name with start date, completed. */
export const COMPLETED_SEED_TRIPS = {
  denali: '2008-06-01', 'mexico-orizaba': '2022-11-14',
  peru: '2023-06-21', africa: '2024-07-08',
};
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Migrate legacy stores: a current-planned trip (or the selected trip
 *  carrying actuals) splits into undated planned original + dated
 *  current copy holding copies of the planned days and the actuals.
 *  Prior profiles become planned. Idempotent. Returns changed records. */
export function migrateTrips(trips = [], days = [], currentTripId = null) {
  const outTrips = [], outDays = [];
  for (const t of trips) {
    const mine = days.filter(d => d.tripId === t.id);
    if (t.id === 'ca14ers') {
      // Summer weekend-cycle simulation, not planned; no labeling.
      // CA = California (not Colorado/CO): correct the legacy name.
      const stripped = plannedTripName(t.name)
        .replace(/\s+repeated-weekend scenario$/i, '')
        .replace(/\s+scenario$/i, '');
      const name = /^(colorado|ca) 14ers$/i.test(stripped)
        ? 'California 14ers' : stripped;
      if (t.kind !== 'simulation' || t.name !== name)
        outTrips.push(normalizeTrip({ ...t, kind: 'simulation', name }));
      continue;
    }
    const seedStart = COMPLETED_SEED_TRIPS[t.id];
    if (seedStart && normalizeTripKind(t.kind) !== 'current') {
      const name = `${plannedTripName(t.name)} ${seedStart}`;
      const maxIdx = Math.max(0, ...mine.map(d => d.dayIndex || 0));
      const endDate = maxIdx ? addDays(seedStart, maxIdx - 1) : t.endDate;
      if (t.kind !== 'completed' || t.name !== name || t.startDate !== seedStart
          || t.endDate !== endDate)
        outTrips.push(normalizeTrip({ ...t, kind: 'completed', name,
          startDate: seedStart, endDate }));
      for (const d of mine) {
        if (d.dayIndex == null) continue;
        const date = addDays(seedStart, d.dayIndex - 1);
        if (d.date !== date) outDays.push(normalizeDay({ ...d, date }));
      }
      continue;
    }
    const isLegacyCurrent = t.kind === 'current-planned'
      || (t.id === currentTripId && normalizeTripKind(t.kind) !== 'current'
          && mine.some(d => d.kind === 'actual'));
    if (isLegacyCurrent && !trips.some(x => x.basedOnTripId === t.id || x.id === `${t.id}-planned`)) {
      const planned = normalizeTrip({ ...t, id: `${t.id}-planned`, kind: 'planned',
        name: plannedTripName(t.name) });
      const current = normalizeTrip({ ...t, kind: 'current', basedOnTripId: planned.id,
        name: datedTripName(t.name, t.startDate, t.endDate) });
      outTrips.push(planned, current);
      for (const d of mine.filter(d => d.kind !== 'actual')) {
        outDays.push(normalizeDay({ ...d, tripId: planned.id }));
        outDays.push(normalizeDay({ ...d, id: newId(), tripId: current.id,
          kind: 'planned', basedOnDayId: d.id }));
      }
      // actuals already carry the current id; no rewrite needed
    } else {
      const kind = normalizeTripKind(t.kind);
      const name = kind === 'planned' || kind === 'simulation'
        ? plannedTripName(t.name)
        : datedTripName(t.name, t.startDate, t.endDate);
      if (kind !== t.kind || name !== t.name)
        outTrips.push(normalizeTrip({ ...t, kind, name }));
    }
  }
  return { trips: outTrips, days: outDays };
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
    dayIndex: d.dayIndex ?? null, label: d.campLabel || d.label || '',
    campLabel: d.campLabel || d.label || '', highpointLabel: d.highpointLabel || '',
    campLabelSource: d.campLabelSource || '', highpointLabelSource: d.highpointLabelSource || '',
    planned: d, actual: null });
  // Duplicate actuals for one date (stale planned-copy vs seed vs manual):
  // highest provenance wins deterministically, never last-write order —
  // a planned-copy row must not shadow the Fremont Pass seed (Dec 17).
  const rank = d => /manual|garmin|phone/i.test(d.source || '') ? 3
    : /recorded/i.test(d.source || '') ? 2
    : /assumed|estimate/i.test(d.source || '') ? 1 : 0;
  for (const d of actual) {
    const k = key(d);
    if (!byKey.has(k)) byKey.set(k, { key: k, date: d.date || null,
      dayIndex: d.dayIndex ?? null, label: d.campLabel || d.label || '',
      campLabel: d.campLabel || d.label || '', highpointLabel: d.highpointLabel || '',
      campLabelSource: d.campLabelSource || '', highpointLabelSource: d.highpointLabelSource || '',
      planned: null, actual: null });
    const cur = byKey.get(k).actual;
    if (!cur || rank(d) >= rank(cur)) byKey.get(k).actual = d;
  }
  const rows = [...byKey.values()].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || '')) ||
    (a.dayIndex ?? 0) - (b.dayIndex ?? 0));
  return rows.map((r, i) => {
    const eff = r.actual || r.planned;
    // Duplicated trip instance (Mark, Dec 17): the plan is copied when the
    // trip starts and each day of the COPY is updated fieldwise with the
    // actual as recorded; future days keep the copied planned values. The
    // original planned days are never mutated. Instance = what the graph
    // draws and the model runs on — no old-planned overlay. A future-dated
    // actual does not overwrite the copy yet (it applies when its day comes).
    const past = !r.date || r.date <= mergePlannedActual.today();
    const instanceSleepFt = past ? (r.actual?.sleepFt ?? r.planned?.sleepFt ?? null)
      : (r.planned?.sleepFt ?? r.actual?.sleepFt ?? null);
    const instanceMaxFt = past ? (r.actual?.maxFt ?? r.planned?.maxFt ?? instanceSleepFt)
      : (r.planned?.maxFt ?? r.actual?.maxFt ?? instanceSleepFt);
    // Camp/high-point labels merge fieldwise like altitudes: a past
    // actual label wins, else the planned label stands.
    const campSrc = past && r.actual?.campLabel ? r.actual : r.planned;
    const highSrc = past && r.actual?.highpointLabel ? r.actual : r.planned;
    return { ...r, index: i,
      campLabel: campSrc?.campLabel || campSrc?.label || '',
      campLabelSource: campSrc?.campLabelSource || '',
      highpointLabel: highSrc?.highpointLabel || '',
      highpointLabelSource: highSrc?.highpointLabelSource || '',
      label: campSrc?.campLabel || campSrc?.label || '',
      plannedSleepFt: r.planned?.sleepFt ?? null, plannedMaxFt: r.planned?.maxFt ?? null,
      actualSleepFt: r.actual?.sleepFt ?? null, actualMaxFt: r.actual?.maxFt ?? null,
      instanceSleepFt, instanceMaxFt,
      sleepFt: instanceSleepFt, maxFt: instanceMaxFt,
      hours: eff?.hours ?? 8,
      source: r.actual?.source || (r.planned ? 'planned' : null),
      maxSource: r.actual?.maxSource || null,
      hasActual: !!r.actual };
  });
}
/** Local today YYYY-MM-DD; mergePlannedActual.today is overridable in tests. */
mergePlannedActual.today = () => { const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    + `-${String(d.getDate()).padStart(2, '0')}`; };
/** Model rows for a merged/planned/prior day list. Days without sleepFt are skipped
 *  for the model but their index is preserved via `dayIndexOut` mapping. */
/** @param {Array<TripDay|MergedDay>} days
 *  @param {Partial<import('./model.js').ModelParams>} [params]
 *  @returns {Array<import('./model.js').ModelRow & {date: string|null,
 *    label: string, sourceDay: TripDay|MergedDay}>} */
export function modelForDays(days, params = {}) {
  const usable = days.filter(d => d.sleepFt != null);
  const rows = simulate(usable.map(d => ({ sleepFt: d.sleepFt,
    maxFt: d.maxFt ?? d.sleepFt, hours: d.hours ?? 8 })), params);
  return rows.map((r, i) => ({ ...r, date: usable[i].date || null,
    label: usable[i].campLabel || usable[i].label || '',
    campLabel: usable[i].campLabel || usable[i].label || '',
    highpointLabel: usable[i].highpointLabel || '', sourceDay: usable[i] }));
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
                               checkins = [], promptTimes = null, prefs = null }) {
  return { app: 'altitude-app', version: 4, exportedAt: new Date().toISOString(),
    entries, trips, days, activities, checkins, promptTimes, prefs };
}
/** @param {string|any} json @returns {ExportBundle} */
export function parseBundle(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (Array.isArray(data))
    return { entries: data, trips: [], days: [], activities: [], checkins: [], promptTimes: null, prefs: null };
  if (data && data.app === 'altitude-app')
    return { entries: data.entries || [], trips: data.trips || [],
             days: data.days || [], activities: data.activities || [],
             checkins: data.checkins || [], promptTimes: data.promptTimes || null,
             prefs: data.prefs || null };
  throw new Error('Unrecognized import file (expected altitude-app bundle or entries array)');
}

/** Warped current-trip simulation (Mark, Dec 15): the trip starts as the
 *  plan; each day up to today, logged actual stats replace the planned
 *  stats (fieldwise — a Garmin actual max keeps planned sleep), future
 *  days stay planned, and ONE continuous simulation carries the state, so
 *  actuals warp the whole future SA/CA curve. `plannedModel` (original
 *  plan-only) is retained in the return for reference/tests but is NOT
 *  drawn — the graph shows only the duplicated, actual-updated instance
 *  (Mark, Dec 17). Undated days
 *  (prior trips) count as past. */
/** @param {MergedDay[]} merged @param {string} today YYYY-MM-DD
 *  @param {Partial<import('./model.js').ModelParams>} [params] */
export function warpedTripModel(merged, today, params = {}) {
  const inputs = merged.map(d => {
    const past = !d.date || d.date <= today;
    // Duplicated instance values (actual-updated copy); fall back to the
    // fieldwise merge for rows built without instance fields.
    const sleepFt = d.instanceSleepFt ?? (past ? (d.actualSleepFt ?? d.plannedSleepFt)
      : (d.plannedSleepFt ?? d.actualSleepFt));
    const maxFt = d.instanceMaxFt ?? (past ? (d.actualMaxFt ?? d.plannedMaxFt ?? sleepFt)
      : (d.plannedMaxFt ?? d.actualMaxFt ?? sleepFt));
    return { date: d.date, label: d.campLabel || d.label, campLabel: d.campLabel || d.label || '',
      highpointLabel: d.highpointLabel || '', sleepFt, maxFt,
      hours: d.hours ?? 8,
      warped: past && d.hasActual };
  });
  const plannedInputs = merged.map(d => ({ date: d.date, label: d.campLabel || d.label,
    campLabel: d.campLabel || d.label || '', highpointLabel: d.highpointLabel || '',
    sleepFt: d.plannedSleepFt ?? d.actualSleepFt,
    maxFt: d.plannedMaxFt ?? d.actualMaxFt ?? d.plannedSleepFt ?? d.actualSleepFt,
    hours: d.hours ?? 8 }));
  const run = list => {
    const usable = list.filter(d => d.sleepFt != null);
    const rows = simulate(usable.map(d => ({ sleepFt: d.sleepFt,
      maxFt: d.maxFt ?? d.sleepFt, hours: d.hours })), params);
    return rows.map((r, i) => ({ ...r, date: usable[i].date || null,
      label: usable[i].campLabel || usable[i].label || '',
      campLabel: usable[i].campLabel || usable[i].label || '',
      highpointLabel: usable[i].highpointLabel || '' }));
  };
  return { inputs, warpedModel: run(inputs), plannedModel: run(plannedInputs) };
}

/** Title UX (Mark, Dec 15 02:17): manual title edit makes a
 *  distinguisher unnecessary — display name is just the title, and
 *  titles must be unique (case/whitespace-insensitive) so the combo
 *  box stays unambiguous. */
/** @param {Trip} trip @returns {string} */
export function tripDisplayName(trip) { return trip.name; }
/** @param {string} name @returns {string} normalized for uniqueness */
export function normalizeTripName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}
/** @param {Trip[]} trips @param {string} name @param {string|null} [excludeId]
 *  @returns {string|null} informative error, or null if usable */
export function tripNameError(trips, name, excludeId = null) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Trip title cannot be blank — enter a name.';
  const clash = (trips || []).find(t => t.id !== excludeId
    && normalizeTripName(t.name) === normalizeTripName(clean));
  return clash
    ? `A trip named “${clash.name}” already exists — titles must be unique. Pick a different name.`
    : null;
}
/** @param {Trip} trip @param {{name?: string}} edit @param {Trip[]} [allTrips]
 *  @returns {Trip} renamed copy; throws informative error on duplicate */
export function renameTrip(trip, edit = {}, allTrips = null) {
  const raw = edit.name?.trim().replace(/\s+/g, ' ') || trip.name;
  const name = ['planned', 'simulation'].includes(normalizeTripKind(trip.kind))
    ? plannedTripName(raw) : datedTripName(raw, trip.startDate, trip.endDate);
  if (allTrips) {
    const err = tripNameError(allTrips, name, trip.id);
    if (err) throw new Error(err);
  }
  const { distinguisher, ...rest } = trip;
  return normalizeTrip({ ...rest, name });
}
/** Edit sleep/max altitudes on one day record (correct a past actual,
 *  adjust a future planned day, or a builder day). Null clears a field;
 *  max is never left below sleep when both are set. Source is stamped
 *  'manual-edit' unless the caller says otherwise, so provenance shows.
 *  @param {TripDay} day @param {{sleepFt?: number|null, maxFt?: number|null,
 *    label?: string, date?: string|null, source?: string}} edit
 *  @returns {TripDay} */
export function editDayAltitudes(day, edit = {}) {
  const sleepFt = edit.sleepFt !== undefined ? num(edit.sleepFt) : day.sleepFt;
  let maxFt = edit.maxFt !== undefined ? num(edit.maxFt) : day.maxFt;
  if (sleepFt != null && maxFt != null && maxFt < sleepFt) maxFt = sleepFt;
  const campLabel = edit.campLabel ?? edit.label ?? day.campLabel ?? day.label ?? '';
  const highpointLabel = edit.highpointLabel ?? day.highpointLabel ?? '';
  return normalizeDay({ ...day, sleepFt, maxFt, campLabel, highpointLabel,
    // A label the user typed is manual (validated by them); untouched
    // seed labels keep their spreadsheet/inferred provenance.
    campLabelSource: (edit.campLabel ?? edit.label) != null
      && (edit.campLabel ?? edit.label) !== (day.campLabel ?? day.label ?? '')
      ? 'manual' : day.campLabelSource,
    highpointLabelSource: edit.highpointLabel != null
      && edit.highpointLabel !== (day.highpointLabel ?? '')
      ? 'manual' : day.highpointLabelSource,
    date: edit.date !== undefined ? (edit.date || null) : day.date,
    source: edit.source || 'manual-edit' });
}
/** Build a new trip + its planned days from Builder rows. Rows:
 *  {date, label, sleepFt, maxFt}. Dates auto-advance daily from startDate
 *  when a row has none. Empty-altitude rows are kept (rest/travel days
 *  can be filled later) but a trip needs a name and >= 1 row.
 *  @param {{name: string, startDate?: string|null, existingTrips?: Trip[],
 *    rows: Array<Record<string, any>>}} input
 *  @returns {{trip: Trip, days: TripDay[]}} */
export function buildTrip(input) {
  const name = plannedTripName(input?.name?.trim() || '');
  if (!input?.name?.trim()) throw new Error('Trip needs a name');
  const rows = (input.rows || []).filter(r => r && (r.date || r.label
    || r.campLabel || r.highpointLabel
    || num(r.sleepFt) != null || num(r.maxFt) != null));
  if (!rows.length) throw new Error('Trip needs at least one day');
  if (input.existingTrips) {
    const err = tripNameError(input.existingTrips, name);
    if (err) throw new Error(err);
  }
  const trip = normalizeTrip({ id: newId(), name,
    kind: 'planned', startDate: input.startDate || rows[0].date || null,
    source: 'trip-builder', notes: '' });
  const start = trip.startDate ? new Date(trip.startDate + 'T00:00:00Z') : null;
  const days = rows.map((r, i) => {
    let date = r.date || null;
    if (!date && start) {
      const d = new Date(start.getTime() + i * 86400000);
      date = d.toISOString().slice(0, 10);
    }
    return editDayAltitudes(normalizeDay({ id: newId(), tripId: trip.id,
      kind: 'planned', date, dayIndex: i,
      campLabel: r.campLabel ?? r.label ?? '', highpointLabel: r.highpointLabel || '',
      campLabelSource: (r.campLabel ?? r.label) ? 'manual' : '',
      highpointLabelSource: r.highpointLabel ? 'manual' : '',
      sleepFt: num(r.sleepFt), maxFt: num(r.maxFt), source: 'trip-builder' }),
      { source: 'trip-builder' });
  });
  trip.endDate = days.at(-1)?.date || null;
  return { trip, days };
}
