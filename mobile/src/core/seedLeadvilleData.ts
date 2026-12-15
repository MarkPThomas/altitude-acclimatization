// Recorded Leadville seed data (pure; seeding logic in ../seedLeadville.ts).
import type { TripDay } from './trips.ts';

// Sleep altitudes are the known towns (Denver ~5,000 ft planned figure,
// Leadville 10,152 ft). Day max only where actually known: Dec 13
// Turquoise Lake hike stayed near town elevation, so max is left null
// rather than invented.
export const SEED_ACTUAL_DAYS: Partial<TripDay>[] = [
  { date: '2026-12-11', label: 'Denver', sleepFt: 5000, maxFt: 5000,
    notes: 'Flew in, stayed Denver.' },
  { date: '2026-12-12', label: 'Leadville', sleepFt: 10152, maxFt: 10152,
    notes: 'Drove up, first Leadville night.' },
  { date: '2026-12-13', label: 'Leadville', sleepFt: 10152, maxFt: null,
    notes: 'Turquoise Lake hike 5.05 mi.' },
  { date: '2026-12-14', label: 'Leadville', sleepFt: 10152, maxFt: 10152,
    notes: 'Leadville acclimatization day.' },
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

