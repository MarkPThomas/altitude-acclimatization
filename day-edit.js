// @ts-check
// Edit-day graph fields (Mark, Dec 17): the day form carries the values
// shown in panels 2-3 — SpO2/HR/PI morning/midday/evening, overnight
// HRV + resting HR — so they can be transcribed manually or corrected
// when synced data is off. Manual saves win over synced/seeded values:
// the picked entry/check-in is updated in place with source 'manual',
// and seed-garmin skips manual rows so a correction is never reverted.
import { spo2SeriesKey } from './chart.js';
import { normalizeCheckin } from './checkins.js';
import { normalizeEntry } from './store.js';

export const DAY_EDIT_CONTEXTS = ['morning', 'midday', 'evening'];
const NOMINAL_TIME = { morning: '07:30', midday: '13:00', evening: '21:00' };
const cap = s => s[0].toUpperCase() + s.slice(1);
export const spo2Field = ctx => `spo2${cap(ctx)}`;
export const hrField = ctx => `hr${cap(ctx)}`;
export const piField = ctx => `pi${cap(ctx)}`;
export const GRAPH_FIELDS = [...DAY_EDIT_CONTEXTS.flatMap(c =>
  [spo2Field(c), hrField(c), piField(c)]), 'hrvMs', 'restingHrBpm'];

const entryDate = e => String(e?.timestamp || e?.datetimeLabel || '').slice(0, 10);
const entryHour = e => {
  const m = /T(\d{2}):(\d{2})/.exec(String(e?.timestamp || ''));
  return m ? +m[1] + +m[2] / 60 : null;
};
const num = v => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

/** Latest SpO2 entry for a date+context bucket (same bucketing as chart). */
export function pickDayEntry(entries = [], date, context) {
  const rows = (entries || []).filter(e => entryDate(e) === date
    && spo2SeriesKey(e, entryHour(e)) === context
    && (e.spo2 != null || e.hr != null || e.pi != null));
  rows.sort((a, b) => String(a.timestamp || a.datetimeLabel || '')
    .localeCompare(String(b.timestamp || b.datetimeLabel || '')));
  return rows.at(-1) || null;
}
/** Morning check-in carrying HRV/RHR for a date (manual row wins). */
export function pickWatchCheckin(checkins = [], date) {
  const rows = (checkins || []).filter(c => c.date === date
    && c.context === 'morning');
  return rows.find(c => c.watchManual) || rows.at(-1) || null;
}
/** Flat form values for a date's graph data ('' when absent). */
export function dayEditGraphValues({ date, entries = [], checkins = [] }) {
  const out = {};
  for (const ctx of DAY_EDIT_CONTEXTS) {
    const e = pickDayEntry(entries, date, ctx);
    out[spo2Field(ctx)] = e?.spo2 ?? '';
    out[hrField(ctx)] = e?.hr ?? '';
    out[piField(ctx)] = e?.pi ?? '';
  }
  const c = pickWatchCheckin(checkins, date);
  out.hrvMs = c?.overnightHrvMs ?? '';
  out.restingHrBpm = c?.overnightRestingHrBpm ?? '';
  return out;
}
/** Which graph groups differ from the snapshot taken when form filled.
 *  Untouched groups are never applied, so saving altitudes alone can't
 *  delete or duplicate readings the user never saw/edited. */
export function changedGraphGroups(values = {}, snapshot = {}) {
  const changed = DAY_EDIT_CONTEXTS.filter(ctx =>
    [spo2Field(ctx), hrField(ctx), piField(ctx)]
      .some(f => String(values[f] ?? '') !== String(snapshot[f] ?? '')));
  if (String(values.hrvMs ?? '') !== String(snapshot.hrvMs ?? '')
    || String(values.restingHrBpm ?? '') !== String(snapshot.restingHrBpm ?? ''))
    changed.push('watch');
  return changed;
}
/** Apply changed graph groups for a date. Returns records to put/remove.
 *  Clearing a context removes its picked entry; clearing HRV/RHR nulls
 *  them on the morning check-in (garminSource manual, seed won't refill). */
export function applyDayEditGraph({ date, values = {}, snapshot = {},
  entries = [], checkins = [], tripId = null, now = new Date().toISOString() }) {
  const entriesToPut = [], entriesToRemove = [], checkinsToPut = [];
  for (const group of changedGraphGroups(values, snapshot)) {
    if (group === 'watch') {
      const cur = pickWatchCheckin(checkins, date);
      checkinsToPut.push(normalizeCheckin({ ...(cur || {}),
        id: cur?.id || `manual-day-${date}-morning`, date, context: 'morning',
        timestamp: cur?.timestamp || `${date}T${NOMINAL_TIME.morning}:00`,
        answers: cur?.answers || {}, tripId: cur?.tripId ?? tripId,
        overnightHrvMs: num(values.hrvMs),
        overnightRestingHrBpm: num(values.restingHrBpm),
        garminSource: 'manual', watchManual: true, updatedAt: now }));
      continue;
    }
    const spo2 = num(values[spo2Field(group)]);
    const hr = num(values[hrField(group)]);
    const pi = num(values[piField(group)]);
    const cur = pickDayEntry(entries, date, group);
    if (spo2 == null && hr == null && pi == null) {
      if (cur) entriesToRemove.push(cur.id);
      continue;
    }
    entriesToPut.push(normalizeEntry({ ...(cur || {}),
      id: cur?.id || `manual-day-${date}-${group}`,
      timestamp: cur?.timestamp || `${date}T${NOMINAL_TIME[group]}:00`,
      datetimeLabel: cur?.datetimeLabel || `${date} ${group}`,
      contextCategory: cur?.contextCategory || group,
      context: cur?.context || group,
      spo2, hr, pi, source: 'manual', updatedAt: now }));
  }
  return { entriesToPut, entriesToRemove, checkinsToPut };
}
