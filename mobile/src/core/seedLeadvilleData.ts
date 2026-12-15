// SF -> now actual-day seed (pure; seeding logic in ../seedLeadville.ts).
import type { TripDay } from './trips.ts';

// Mark, Dec 15 2026: Dec 1-10 Burlingame home baseline ASSUMED ~50 ft
// sleep/highpoint (no known altitude days, source seed-assumed);
// Dec 11 Denver 5,280 ft (flight cabin excluded); Dec 12 Leadville sleep
// 10,152 ft, highpoint Fremont Pass ~11,318 ft drive; Dec 13 Turquoise
// Lake highpoint ~10,400 ft ESTIMATE (5.05 mi / 394 ft gain,
// source seed-estimate); Dec 14-15 Leadville 10,152 ft. Pre-trip actuals
// feed the graph model so past SA/CA compute from the home baseline.
export const SEED_ACTUAL_DAYS: Partial<TripDay>[] = [
  { date: '2026-12-01', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-02', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-03', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-04', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-05', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-06', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-07', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-08', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-09', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-10', label: 'Burlingame (home)', sleepFt: 50, maxFt: 50, source: 'seed-assumed',
    notes: 'Assumed home baseline (~50 ft) — no known altitude days.' },
  { date: '2026-12-11', label: 'Denver', sleepFt: 5280, maxFt: 5280, source: 'seed-recorded',
    notes: 'Flew SFO to Denver, stayed Denver. Flight cabin altitude excluded.' },
  { date: '2026-12-12', label: 'Leadville', sleepFt: 10152, maxFt: 11318, source: 'seed-recorded',
    notes: 'Drove Denver to Leadville; highpoint Fremont Pass (~11,318 ft). First Leadville night.' },
  { date: '2026-12-13', label: 'Leadville', sleepFt: 10152, maxFt: 10400, source: 'seed-estimate',
    notes: 'Turquoise Lake hike 5.05 mi / 394 ft gain; highpoint ~10,400 ft (estimate).' },
  { date: '2026-12-14', label: 'Leadville', sleepFt: 10152, maxFt: 10152, source: 'seed-recorded',
    notes: 'Leadville acclimatization day.' },
  { date: '2026-12-15', label: 'Leadville', sleepFt: 10152, maxFt: 10152, source: 'seed-recorded',
    notes: 'Leadville, so far today (seeded Dec 15).' },
];

export const SEED_SPO2: {
  timestamp: string; spo2: number; pi: number; hr: number;
  context: string; altitudeFt: number | null; note: string;
}[] = [
  { timestamp: '2026-12-09T20:00:00', spo2: 96.5, pi: 7.0, hr: 70, context: 'home, after climbing', altitudeFt: null, note: '96-97 range' },
  { timestamp: '2026-12-10T08:00:00', spo2: 97, pi: 4.8, hr: 78, context: 'home, morning', altitudeFt: null, note: 'not clean baseline' },
  { timestamp: '2026-12-10T20:00:00', spo2: 97, pi: 4.3, hr: 63, context: 'home, evening', altitudeFt: null, note: '' },
  { timestamp: '2026-12-12T12:00:00', spo2: 95, pi: 5.0, hr: 70, context: 'Denver, noon', altitudeFt: 5280, note: 'Denver anchor' },
  { timestamp: '2026-12-12T22:00:00', spo2: 90, pi: 5.5, hr: 80, context: 'Leadville, late evening', altitudeFt: 10152, note: 'first night, much alcohol' },
  { timestamp: '2026-12-13T08:00:00', spo2: 93, pi: 5.3, hr: 63, context: 'Leadville, morning', altitudeFt: 10152, note: 'clean morning anchor' },
  { timestamp: '2026-12-13T17:23:00', spo2: 86, pi: 3.2, hr: 84, context: 'Leadville, after hike', altitudeFt: 10152, note: 'post-exertion, cold, low PI' },
  { timestamp: '2026-12-13T17:27:00', spo2: 85, pi: 7.7, hr: 77, context: 'Leadville, after nap', altitudeFt: 10152, note: 'post-sleep' },
  { timestamp: '2026-12-14T01:44:00', spo2: 85, pi: 7.3, hr: 71, context: 'Leadville, bedtime', altitudeFt: 10152, note: 'second night' },
  { timestamp: '2026-12-14T07:24:00', spo2: 81, pi: 7.4, hr: 69, context: 'Leadville, just woke', altitudeFt: 10152, note: 'sleep value, not morning anchor' },
  { timestamp: '2026-12-14T11:51:00', spo2: 90, pi: 2.1, hr: 72, context: 'Leadville, awake', altitudeFt: 10152, note: 'low PI, drainage/cough' },
  { timestamp: '2026-12-14T13:41:00', spo2: 91, pi: 5.2, hr: 77, context: 'Leadville, awake', altitudeFt: 10152, note: 'good PI' },
];


/** Seed days still needing a write: missing dates fill in; earlier seed
 *  rows (id seed-actual-<date>) upgrade to current seed values; a
 *  manually logged actual for a date is never overwritten. */
export function seedActualsToApply(existingActual: Partial<TripDay>[]): Partial<TripDay>[] {
  const byDate = new Map(existingActual.filter(d => d.date).map(d => [d.date as string, d]));
  return SEED_ACTUAL_DAYS.filter(seed => {
    const cur = seed.date ? byDate.get(seed.date) : undefined;
    if (!cur) return true;
    if (cur.id !== `seed-actual-${seed.date}`) return false;
    return cur.sleepFt !== seed.sleepFt || cur.maxFt !== seed.maxFt ||
      cur.label !== seed.label || cur.source !== seed.source || cur.notes !== seed.notes;
  });
}
