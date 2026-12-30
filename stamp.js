// @ts-check
// Manual altitude stamp (Mark, Dec 30): tap, see current altitude, declare
// Sleeping or Max himself — time of day only pre-selects the choice, it
// never decides. A stamp is a manual/recorded value for today and
// outranks seed/sync (provenance rank in mergePlannedActual).
import { normalizeDay } from './trips.js';

/** Pre-select only: late afternoon/evening/night -> sleeping, from
 *  4 AM through mid-afternoon -> max. Mark can always flip it. */
export function suggestedStampKind(date = new Date()) {
  const h = date.getHours();
  return (h >= 15 || h < 4) ? 'sleep' : 'max';
}

/** Apply a declared stamp to today's actual day.
 *  `existing` = today's actual day if any (seed or manual); `planned` =
 *  today's planned day for labels only. Without an existing actual, the
 *  other field stays blank (planned value still shows fieldwise in the
 *  merged instance) — a stamp never promotes a planned value to manual.
 *  Max stamps never lower an already-higher recorded max. */
export function applyStamp({ existing = null, planned = null, tripId, date,
                             kind, altitudeFt, id }) {
  const ft = Number(altitudeFt);
  if (!Number.isFinite(ft) || ft <= 0) throw new Error('Enter an altitude');
  if (kind !== 'sleep' && kind !== 'max') throw new Error('Choose Sleeping or High point');
  const base = existing || {
    id, tripId, kind: 'actual', date, hours: 8, activity: '',
    label: planned?.campLabel || planned?.label || '',
    campLabel: planned?.campLabel || planned?.label || '',
    campLabelSource: planned?.campLabelSource || '',
    highpointLabel: planned?.highpointLabel || '',
    highpointLabelSource: planned?.highpointLabelSource || '',
    sleepFt: null, maxFt: null, notes: '',
  };
  let sleepFt = base.sleepFt ?? null;
  let maxFt = base.maxFt ?? null;
  if (kind === 'sleep') {
    sleepFt = ft;
    if (maxFt != null && maxFt < sleepFt) maxFt = sleepFt;
  } else {
    maxFt = maxFt != null ? Math.max(maxFt, ft) : ft;
  }
  return normalizeDay({ ...base, tripId: base.tripId || tripId,
    kind: 'actual', date: base.date || date, sleepFt, maxFt,
    source: 'manual-stamp' });
}
