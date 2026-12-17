// @ts-check
// SF -> now actual-day seed (Mark, Dec 15 2026): Dec 1-10 Burlingame home
// baseline ASSUMED ~50 ft sleep/highpoint (no known altitude days);
// Dec 11 Denver 5,280 ft (flight cabin excluded); Dec 12 Leadville sleep
// 10,152 ft, highpoint Fremont Pass ~11,318 ft drive; Dec 13 Turquoise
// Lake highpoint ~10,400 ft ESTIMATE (5.05 mi / 394 ft gain); Dec 14-15 Leadville 10,152 ft; Dec 16 Denver overnight
// cafe 5,280 ft (Fremont Pass assumed highpoint); Dec 17 Quito travel assumed. These pre-trip actuals feed the merged model so
// past SA/CA curves compute from the home baseline, not from Denver.
// Idempotent: fills missing dates and upgrades only earlier seed rows
// (id seed-actual-<date>); a manually logged actual is never overwritten.
export const SEED_ACTUAL_DAYS = [
 {
  "id": "seed-actual-2026-12-01",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-01",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-02",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-02",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-03",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-03",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-04",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-04",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-05",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-05",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-06",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-06",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-07",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-07",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-08",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-08",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-09",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-09",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-10",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-10",
  "label": "Burlingame (home)",
  "sleepFt": 50,
  "maxFt": 50,
  "source": "seed-assumed",
  "notes": "Assumed home baseline (~50 ft) \u2014 no known altitude days."
 },
 {
  "id": "seed-actual-2026-12-11",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-11",
  "label": "Denver",
  "sleepFt": 5280,
  "maxFt": 5280,
  "source": "seed-recorded",
  "notes": "Flew SFO to Denver, stayed Denver. Flight cabin altitude excluded."
 },
 {
  "id": "seed-actual-2026-12-12",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-12",
  "label": "Leadville",
  "sleepFt": 10152,
  "maxFt": 11318,
  "source": "seed-recorded",
  "maxSource": "seed-assumed",
  "notes": "Drove Denver to Leadville; highpoint Fremont Pass (~11,318 ft). First Leadville night."
 },
 {
  "id": "seed-actual-2026-12-13",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-13",
  "label": "Leadville",
  "sleepFt": 10152,
  "maxFt": 10400,
  "source": "seed-estimate",
  "notes": "Turquoise Lake hike 5.05 mi / 394 ft gain; highpoint ~10,400 ft (estimate)."
 },
 {
  "id": "seed-actual-2026-12-14",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-14",
  "label": "Leadville",
  "sleepFt": 10152,
  "maxFt": 10152,
  "source": "seed-recorded",
  "notes": "Leadville acclimatization day."
 },
 {
  "id": "seed-actual-2026-12-15",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-15",
  "label": "Leadville",
  "sleepFt": 10152,
  "maxFt": 10152,
  "source": "seed-recorded",
  "notes": "Leadville acclimatization day."
 },
 {
  "id": "seed-actual-2026-12-16",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-16",
  "label": "Denver (overnight cafe)",
  "sleepFt": 5280,
  "maxFt": 11318,
  "source": "seed-recorded",
  "maxSource": "seed-assumed",
  "notes": "Checked out Leadville, drove to Denver (Fremont Pass ~11,318 ft assumed); overnight at lil Coffea, no hotel sleep. Sleep altitude = Denver ~5,280 ft."
 },
 {
  "id": "seed-actual-2026-12-17",
  "tripId": "south-america-2026-27",
  "kind": "actual",
  "activity": "",
  "exertion": 1,
  "hours": 8,
  "date": "2026-12-17",
  "label": "Quito (travel day)",
  "sleepFt": 9350,
  "maxFt": 9350,
  "source": "seed-assumed",
  "notes": "Assumed travel day DEN-MIA-Quito, sleep Quito ~9,350 ft. Flight cabin altitude excluded. Confirm after arrival."
 }
];

/** Seed days that still need writing given existing actual days. */
export function seedActualsToApply(existingActual = []) {
  const byDate = new Map(existingActual.filter(d => d && d.date).map(d => [d.date, d]));
  return SEED_ACTUAL_DAYS.filter(seed => {
    const cur = byDate.get(seed.date);
    if (!cur) return true;
    if (cur.id !== seed.id) return false; // Mark's own log wins
    return cur.sleepFt !== seed.sleepFt || cur.maxFt !== seed.maxFt ||
      cur.label !== seed.label || cur.source !== seed.source ||
      (cur.maxSource || null) !== (seed.maxSource || null) || cur.notes !== seed.notes;
  });
}
