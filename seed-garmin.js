// @ts-check
// Garmin Personal API seed Dec 10-16, 2026 (pulled Dec 17, 2026): morning
// check-ins with RHR / overnight HRV (lastNightAvg) / Body Battery at wake /
// avg stress / sleep hours+score / daily avg SpO2. garminSource='garmin-api'.
// Idempotent: fills missing dates, upgrades own seed rows, and merges into an
// existing morning check-in only where Garmin fields are still empty
// (manual values win; answers/notes never touched).
import { findCheckinFor, mergeSyncedWatchFields } from './checkins.js';

export const SEED_GARMIN_CHECKINS = [
 { id: 'seed-garmin-2026-12-10', date: '2026-12-10', context: 'morning',
   timestamp: '2026-12-10T07:30:00', answers: {}, altitudeFt: 50,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 54, overnightHrvMs: 40, garminBodyBattery: 52,
   garminStress: 29, garminSleepHours: 7.47, garminSleepScore: 69,
   garminSpo2Avg: 95, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 10-16 seed.' },
 { id: 'seed-garmin-2026-12-11', date: '2026-12-11', context: 'morning',
   timestamp: '2026-12-11T07:30:00', answers: {}, altitudeFt: 5280,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 53, overnightHrvMs: 45, garminBodyBattery: 49,
   garminStress: 33, garminSleepHours: 3.9, garminSleepScore: 43,
   garminSpo2Avg: 95, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 10-16 seed.' },
 { id: 'seed-garmin-2026-12-12', date: '2026-12-12', context: 'morning',
   timestamp: '2026-12-12T07:30:00', answers: {}, altitudeFt: 5280,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 52, overnightHrvMs: 52, garminBodyBattery: 68,
   garminStress: 45, garminSleepHours: 7.55, garminSleepScore: 73,
   garminSpo2Avg: 90, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 10-16 seed.' },
 { id: 'seed-garmin-2026-12-13', date: '2026-12-13', context: 'morning',
   timestamp: '2026-12-13T07:30:00', answers: {}, altitudeFt: 10152,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 55, overnightHrvMs: 39, garminBodyBattery: 13,
   garminStress: 53, garminSleepHours: 2.57, garminSleepScore: 8,
   garminSpo2Avg: 83, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 10-16 seed.' },
 { id: 'seed-garmin-2026-12-14', date: '2026-12-14', context: 'morning',
   timestamp: '2026-12-14T07:30:00', answers: {}, altitudeFt: 10152,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 61, overnightHrvMs: 31, garminBodyBattery: 11,
   garminStress: 51, garminSleepHours: 4.9, garminSleepScore: 26,
   garminSpo2Avg: 84, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 10-16 seed.' },
 { id: 'seed-garmin-2026-12-15', date: '2026-12-15', context: 'morning',
   timestamp: '2026-12-15T07:30:00', answers: {}, altitudeFt: 10152,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 56, overnightHrvMs: 34, garminBodyBattery: 18,
   garminStress: 43, garminSleepHours: 4.97, garminSleepScore: 40,
   garminSpo2Avg: 83, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 10-16 seed.' },
 { id: 'seed-garmin-2026-12-16', date: '2026-12-16', context: 'morning',
   timestamp: '2026-12-16T07:30:00', answers: {}, altitudeFt: 10152,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 54, overnightHrvMs: 42, garminBodyBattery: 48,
   garminStress: 49, garminSleepHours: 8.17, garminSleepScore: 63,
   garminSpo2Avg: 85, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 10-16 seed.' },
];

const FIELDS = ['overnightRestingHrBpm','overnightHrvMs','garminBodyBattery',
  'garminStress','garminSleepHours','garminSleepScore','garminSpo2Avg'];

/** Rows to write given existing check-ins. Manual Garmin values win. */
export function seedGarminToApply(existing = []) {
  const mornings = new Map(existing.filter(c => c && c.date && c.context === 'morning')
    .map(c => [c.date, c]));
  const out = [];
  for (const seed of SEED_GARMIN_CHECKINS) {
    const cur = mornings.get(seed.date);
    if (!cur) { out.push(seed); continue; }
    // Manual correction wins outright — never revert/refill it (Mark Dec 17).
    if (cur.watchManual) continue;
    if (cur.id === seed.id) {
      if (FIELDS.some(f => cur[f] !== seed[f]) || cur.garminSource !== 'garmin-api')
        out.push({ ...cur, ...Object.fromEntries(FIELDS.map(f => [f, seed[f]])),
          garminSource: 'garmin-api' });
      continue;
    }
    const fill = Object.fromEntries(FIELDS.filter(f => cur[f] == null)
      .map(f => [f, seed[f]]));
    if (Object.keys(fill).length)
      out.push({ ...cur, ...fill,
        garminSource: cur.garminSource || 'garmin-api' });
  }
  return out;
}

/** Merge seed rows into existing check-ins. Synced fields pre-fill/update;
 *  differing manual values stay and come back as conflicts to resolve. */
export function seedGarminMerges(existing = []) {
  const records = [], conflicts = [];
  for (const seed of SEED_GARMIN_CHECKINS) {
    const cur = findCheckinFor(existing, seed.date, 'morning');
    const m = mergeSyncedWatchFields(cur, seed, { source: 'garmin-api' });
    conflicts.push(...m.conflicts);
    if (!cur || m.applied.length) records.push(m.record);
  }
  return { records, conflicts };
}
