// @ts-check
// Garmin Personal API seed Dec 10-16 + Dec 18, 2026-Jan 2, 2027 (pulled Dec 17 + Dec 24, 2026 + Jan 2, 2027; Dec 17 no HRV/sleep, cafe night): morning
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
 { id: 'seed-garmin-2026-12-18', date: '2026-12-18', context: 'morning',
   timestamp: '2026-12-18T07:30:00', answers: {}, altitudeFt: 9350,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 58, overnightHrvMs: 41, garminBodyBattery: 25,
   garminStress: 45, garminSleepHours: 4.85, garminSleepScore: 60,
   garminSpo2Avg: 91, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 18-24 seed.' },
 { id: 'seed-garmin-2026-12-19', date: '2026-12-19', context: 'morning',
   timestamp: '2026-12-19T07:30:00', answers: {}, altitudeFt: 9350,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 54, overnightHrvMs: 36, garminBodyBattery: 42,
   garminStress: 31, garminSleepHours: 9.56, garminSleepScore: 42,
   garminSpo2Avg: 89, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 18-24 seed.' },
 { id: 'seed-garmin-2026-12-20', date: '2026-12-20', context: 'morning',
   timestamp: '2026-12-20T07:30:00', answers: {}, altitudeFt: 9350,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 51, overnightHrvMs: 49, garminBodyBattery: 72,
   garminStress: 36, garminSleepHours: 6.1, garminSleepScore: 54,
   garminSpo2Avg: 88, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 18-24 seed.' },
 { id: 'seed-garmin-2026-12-21', date: '2026-12-21', context: 'morning',
   timestamp: '2026-12-21T07:30:00', answers: {}, altitudeFt: 9350,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 56, overnightHrvMs: 38, garminBodyBattery: 38,
   garminStress: 48, garminSleepHours: 5.68, garminSleepScore: 36,
   garminSpo2Avg: 87, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 18-24 seed.' },
 { id: 'seed-garmin-2026-12-22', date: '2026-12-22', context: 'morning',
   timestamp: '2026-12-22T07:30:00', answers: {}, altitudeFt: 10168,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 57, overnightHrvMs: 33, garminBodyBattery: 29,
   garminStress: 36, garminSleepHours: 7.67, garminSleepScore: 46,
   garminSpo2Avg: 89, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 18-24 seed.' },
 { id: 'seed-garmin-2026-12-23', date: '2026-12-23', context: 'morning',
   timestamp: '2026-12-23T07:30:00', answers: {}, altitudeFt: 10168,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 54, overnightHrvMs: 48, garminBodyBattery: 59,
   garminStress: 33, garminSleepHours: 6.07, garminSleepScore: 67,
   garminSpo2Avg: 85, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 18-24 seed.' },
 { id: 'seed-garmin-2026-12-24', date: '2026-12-24', context: 'morning',
   timestamp: '2026-12-24T07:30:00', answers: {}, altitudeFt: 15500,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 59, overnightHrvMs: 35, garminBodyBattery: 33,
   garminStress: 37, garminSleepHours: 5.42, garminSleepScore: 44,
   garminSpo2Avg: 81, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 18-24 seed.' },
 { id: 'seed-garmin-2026-12-25', date: '2026-12-25', context: 'morning',
   timestamp: '2026-12-25T07:30:00', answers: {}, altitudeFt: 7218,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 53, overnightHrvMs: 49, garminBodyBattery: 87,
   garminStress: 20, garminSleepHours: 4.65, garminSleepScore: 51,
   garminSpo2Avg: 89, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 25-26 seed.' },
 { id: 'seed-garmin-2026-12-26', date: '2026-12-26', context: 'morning',
   timestamp: '2026-12-26T07:30:00', answers: {}, altitudeFt: 15092,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 59, overnightHrvMs: null, garminBodyBattery: 46,
   garminStress: 58, garminSleepHours: 1.95, garminSleepScore: 30,
   garminSpo2Avg: null, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 25-26 seed; HRV/SpO2 avg not reported for 1.95 h refugio sleep.' },
 { id: 'seed-garmin-2026-12-27', date: '2026-12-27', context: 'morning',
   timestamp: '2026-12-27T07:30:00', answers: {}, altitudeFt: 10827,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 55, overnightHrvMs: 40, garminBodyBattery: 38,
   garminStress: 34, garminSleepHours: 6.63, garminSleepScore: 47,
   garminSpo2Avg: 85, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 27-Jan 2 seed (pulled Jan 2, 2027).' },
 { id: 'seed-garmin-2026-12-28', date: '2026-12-28', context: 'morning',
   timestamp: '2026-12-28T07:30:00', answers: {}, altitudeFt: 10827,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 53, overnightHrvMs: 48, garminBodyBattery: 61,
   garminStress: 29, garminSleepHours: 5.73, garminSleepScore: 52,
   garminSpo2Avg: 88, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 27-Jan 2 seed (pulled Jan 2, 2027).' },
 { id: 'seed-garmin-2026-12-29', date: '2026-12-29', context: 'morning',
   timestamp: '2026-12-29T07:30:00', answers: {}, altitudeFt: 15580,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 59, overnightHrvMs: null, garminBodyBattery: 44,
   garminStress: 44, garminSleepHours: 3.2, garminSleepScore: 43,
   garminSpo2Avg: null, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 27-Jan 2 seed; HRV/SpO2 avg not reported for 3.2 h Antisana camp sleep.' },
 { id: 'seed-garmin-2026-12-30', date: '2026-12-30', context: 'morning',
   timestamp: '2026-12-30T07:30:00', answers: {}, altitudeFt: 7218,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 54, overnightHrvMs: 48, garminBodyBattery: 69,
   garminStress: 20, garminSleepHours: 8.4, garminSleepScore: 78,
   garminSpo2Avg: 89, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 27-Jan 2 seed (pulled Jan 2, 2027).' },
 { id: 'seed-garmin-2026-12-31', date: '2026-12-31', context: 'morning',
   timestamp: '2026-12-31T07:30:00', answers: {}, altitudeFt: 7218,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 48, overnightHrvMs: 62, garminBodyBattery: 100,
   garminStress: 26, garminSleepHours: 8.55, garminSleepScore: 77,
   garminSpo2Avg: 90, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 27-Jan 2 seed (pulled Jan 2, 2027).' },
 { id: 'seed-garmin-2027-01-01', date: '2027-01-01', context: 'morning',
   timestamp: '2027-01-01T07:30:00', answers: {}, altitudeFt: 15958,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 56, overnightHrvMs: 24, garminBodyBattery: 9,
   garminStress: 39, garminSleepHours: 1.22, garminSleepScore: 16,
   garminSpo2Avg: 87, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 27-Jan 2 seed; 1.22 h sleep after Cotopaxi summit night.' },
 { id: 'seed-garmin-2027-01-02', date: '2027-01-02', context: 'morning',
   timestamp: '2027-01-02T07:30:00', answers: {}, altitudeFt: 4920,
   altitudeSource: 'seed-actual sleep', tripId: 'south-america-2026-27',
   overnightRestingHrBpm: 50, overnightHrvMs: 51, garminBodyBattery: 81,
   garminStress: null, garminSleepHours: 7.45, garminSleepScore: 82,
   garminSpo2Avg: 93, garminSource: 'garmin-api',
   note: 'Garmin Personal API Dec 27-Jan 2 seed (pulled Jan 2, 2027 morning; stress partial-day, left null; Miramelindo altitude approx).' },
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
