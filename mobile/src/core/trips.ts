// Trips: planned vs actual per-day log — TypeScript port of ../../trips.js
// (merge/model/bundle parts; Garmin-activity linking kept, storage in db.ts).
import { simulate, type ModelParams, type ModelRow } from './model.ts';
import { newId, numOrNull } from './util.ts';

export interface TripDay {
  id: string; tripId: string | null; kind: string; date: string | null;
  dayIndex?: number | null; label: string; activity?: string;
  sleepFt: number | null; maxFt: number | null;
  exertion?: number; hours?: number; source: string; notes?: string;
  activityId?: string | null; entryIds?: string[];
  [k: string]: unknown;
}
export interface Trip {
  id: string; name: string; kind: string;
  startDate: string | null; endDate: string | null; source: string; notes: string;
  [k: string]: unknown;
}
export function normalizeDay(raw: Record<string, any>): TripDay {
  return { ...raw, id: raw.id || newId(), tripId: raw.tripId || null,
    kind: raw.kind || 'actual', date: raw.date || null,
    dayIndex: numOrNull(raw.dayIndex), label: raw.label || '', activity: raw.activity || '',
    sleepFt: numOrNull(raw.sleepFt), maxFt: numOrNull(raw.maxFt),
    exertion: numOrNull(raw.exertion) ?? 1, hours: numOrNull(raw.hours) ?? 8,
    source: raw.source || 'manual', notes: raw.notes || '',
    activityId: raw.activityId || null, entryIds: raw.entryIds || [] };
}
export function normalizeTrip(raw: Record<string, any>): Trip {
  return { ...raw, id: raw.id || newId(), name: raw.name || 'Untitled trip',
    kind: raw.kind || 'current-planned', startDate: raw.startDate || null,
    endDate: raw.endDate || null, source: raw.source || '', notes: raw.notes || '' };
}
export interface MergedDay {
  key: string; date: string | null; dayIndex: number | null; label: string;
  planned: TripDay | null; actual: TripDay | null; index: number;
  plannedSleepFt: number | null; plannedMaxFt: number | null;
  actualSleepFt: number | null; actualMaxFt: number | null;
  sleepFt: number | null; maxFt: number | null;
  exertion: number; hours: number; source: string | null; hasActual: boolean;
}
/** Merge planned + actual days by date (fallback dayIndex). Effective
 *  sleep/max = actual when logged, else planned — the series the model runs
 *  on as the trip plays out. Planned series is kept untouched. */
export function mergePlannedActual(planned: TripDay[] = [], actual: TripDay[] = []): MergedDay[] {
  const key = (d: TripDay) => d.date || `day-${d.dayIndex}`;
  const byKey = new Map<string, Omit<MergedDay, 'index' | 'plannedSleepFt' | 'plannedMaxFt' |
    'actualSleepFt' | 'actualMaxFt' | 'sleepFt' | 'maxFt' | 'exertion' | 'hours' | 'source' | 'hasActual'>>();
  for (const d of planned) byKey.set(key(d), { key: key(d), date: d.date || null,
    dayIndex: d.dayIndex ?? null, label: d.label || '', planned: d, actual: null });
  for (const d of actual) {
    const k = key(d);
    if (!byKey.has(k)) byKey.set(k, { key: k, date: d.date || null,
      dayIndex: d.dayIndex ?? null, label: d.label || '', planned: null, actual: null });
    const row = byKey.get(k)!;
    row.actual = d;
    if (d.label) row.label = d.label;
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
export type ModelDayRow = ModelRow & { date: string | null; label: string; sourceDay: MergedDay | TripDay };
/** Model rows for a merged/planned day list. Days without sleepFt are skipped. */
export function modelForDays(days: (MergedDay | TripDay)[], params: Partial<ModelParams> = {}): ModelDayRow[] {
  const usable = days.filter(d => d.sleepFt != null);
  const rows = simulate(usable.map(d => ({ sleepFt: d.sleepFt as number,
    maxFt: d.maxFt ?? (d.sleepFt as number), exertion: d.exertion ?? 1, hours: d.hours ?? 8 })), params);
  return rows.map((r, i) => ({ ...r, date: usable[i].date || null,
    label: usable[i].label || '', sourceDay: usable[i] }));
}
/** SpO2 entries belonging to a calendar date (timestamp/datetimeLabel prefix). */
export function entriesForDate<T extends { timestamp?: string; datetimeLabel?: string }>(
  entries: T[], date: string | null,
): T[] {
  if (!date) return [];
  return entries.filter(e => String(e.timestamp || e.datetimeLabel || '').startsWith(date));
}
/** Raise a day's maxFt to an activity/track max (never lowers a higher
 *  manual max), keep sleepFt unless `sleepFt` is supplied. Used for both
 *  Garmin imports (PWA) and phone-track derivation (here, source 'phone'). */
export function applyActivityToDay(
  day: Partial<TripDay> | null,
  activity: { maxFt?: number | null; sleepFt?: number | null; date?: string | null;
              id?: string; name?: string; format?: string; durationMin?: number | null;
              source?: string } | null,
): TripDay {
  const maxFt = Math.max(day?.maxFt ?? -Infinity, activity?.maxFt ?? -Infinity);
  const src = activity?.source || 'garmin';
  return normalizeDay({ ...(day || {}), kind: 'actual',
    date: day?.date || activity?.date || null,
    sleepFt: activity?.sleepFt ?? day?.sleepFt ?? null,
    maxFt: Number.isFinite(maxFt) ? maxFt : null,
    source: src, activityId: activity?.id || day?.activityId || null,
    notes: [day?.notes, activity ? `${src === 'phone' ? 'Phone track' : 'Garmin'}: ` +
      `${activity.name || activity.format || ''} ` +
      `max ${activity.maxFt != null ? Math.round(activity.maxFt) + ' ft' : '?'}` +
      `${activity.durationMin != null ? `, ${Math.round(activity.durationMin)} min` : ''}` : '']
      .filter(Boolean).join(' · ') });
}
export function tripSummary(trip: Trip, planned: TripDay[] = [], actual: TripDay[] = []) {
  const merged = mergePlannedActual(planned, actual);
  const sleeps = merged.map(r => r.sleepFt).filter((v): v is number => v != null);
  const maxes = merged.map(r => r.maxFt).filter((v): v is number => v != null);
  return { id: trip.id, name: trip.name, kind: trip.kind, days: merged.length,
    actualDays: merged.filter(r => r.hasActual).length,
    maxSleepFt: sleeps.length ? Math.max(...sleeps) : null,
    maxFt: maxes.length ? Math.max(...maxes) : null,
    startDate: trip.startDate, endDate: trip.endDate, source: trip.source };
}
/** Whole-app export bundle (v3 shape, same as PWA; mobile adds trackPoints).
 *  Import in the PWA accepts v3/v2/entries array/CSV. */
export function exportBundle({ entries = [], trips = [], days = [], activities = [],
                               checkins = [], snapshots = [],
                               promptTimes = null, trackPoints = [] }: {
  entries?: unknown[]; trips?: unknown[]; days?: unknown[]; activities?: unknown[];
  checkins?: unknown[]; snapshots?: unknown[];
  promptTimes?: unknown; trackPoints?: unknown[];
}) {
  return { app: 'altitude-app', version: 3, exportedAt: new Date().toISOString(),
    entries, trips, days, activities, checkins, snapshots, promptTimes, trackPoints };
}
export function parseBundle(json: string | Record<string, any>) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (Array.isArray(data))
    return { entries: data, trips: [], days: [], activities: [], checkins: [],
             snapshots: [], promptTimes: null, trackPoints: [] };
  if (data && data.app === 'altitude-app')
    return { entries: data.entries || [], trips: data.trips || [],
             days: data.days || [], activities: data.activities || [],
             checkins: data.checkins || [], snapshots: data.snapshots || [],
             promptTimes: data.promptTimes || null,
             trackPoints: data.trackPoints || [] };
  throw new Error('Unrecognized import file (expected altitude-app bundle or entries array)');
}

/** Editable trip title (Mark, Dec 15 layout): persisted in kv under this
 *  key; blank/whitespace falls back to the seed trip name. */
export const TRIP_TITLE_KEY = 'tripTitle';
export function normalizeTripTitle(raw: unknown, fallback: string): string {
  const t = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  return (t || fallback).slice(0, 120);
}
/** Titles must be unique (Mark, Dec 15 02:17 — no distinguisher).
 *  Returns an informative error or null. */
export function tripTitleError(
  name: string, existingNames: string[], currentName?: string,
): string | null {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return 'Trip title cannot be blank — enter a name.';
  const clash = existingNames.find(n =>
    n.trim().replace(/\s+/g, ' ').toLowerCase() === clean.toLowerCase()
    && n !== currentName);
  return clash
    ? `A trip named “${clash}” already exists — titles must be unique. Pick a different name.`
    : null;
}

/** Trip Builder (Mark, Dec 15): edit/add planned days' sleep/max altitudes,
 *  persisted in the days table (kind 'planned'). Pure validation/build so
 *  the screen and tests share one rule set. Altitudes are canonical feet;
 *  the screen converts to/from the display unit. */
export function isValidDateStr(s: unknown): s is string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1
    && dt.getUTCDate() === d;
}
export function nextDateStr(date: string): string {
  const dt = new Date(`${date}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}
export interface PlannedDayInput {
  date: string; label?: string;
  sleepFt: number | null; maxFt: number | null;
}
export type PlannedDayResult =
  | { ok: true; day: TripDay } | { ok: false; error: string };
export function buildPlannedDay(
  input: PlannedDayInput, existing?: TripDay | null, tripId?: string | null,
): PlannedDayResult {
  if (!isValidDateStr(input.date))
    return { ok: false, error: 'Date must be a real YYYY-MM-DD date.' };
  for (const [name, v] of [['Sleep', input.sleepFt], ['Max', input.maxFt]] as const) {
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 30000))
      return { ok: false, error: `${name} altitude must be 0–30,000 ft (or blank).` };
  }
  if (input.sleepFt != null && input.maxFt != null && input.maxFt < input.sleepFt)
    return { ok: false, error: 'Max altitude is below sleep altitude.' };
  return { ok: true, day: normalizeDay({
    ...(existing || {}),
    id: existing?.id || `planned-${input.date}`,
    tripId: existing?.tripId || tripId || null,
    kind: 'planned', date: input.date,
    label: (input.label ?? existing?.label ?? '').trim(),
    sleepFt: input.sleepFt, maxFt: input.maxFt,
    // Edited/added in Builder; seed rows keep their provenance until edited.
    source: 'builder', notes: existing?.notes || '',
  }) };
}
/** A planned day already on `date` (other than the row being edited) —
 *  adding another would collide on UNIQUE(tripId, kind, date). */
export function plannedDayConflict(
  planned: TripDay[], date: string, excludeId?: string,
): TripDay | null {
  return planned.find(d => d.date === date && d.id !== excludeId) ?? null;
}
