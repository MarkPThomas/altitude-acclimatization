// Seed SF->now actual history (Dec 1-15, 2026; Dec 1-10 home assumed,
// Dec 13 highpoint estimated) + the 12 SpO2 readings
// from the PWA seed (../seed-data.json, spo2-leadville-log.csv) so the
// Graph tab shows real recorded history on first open, not just plan.
// Idempotent: fills missing dates, upgrades only earlier seed rows,
// never overwrites Mark's own logged actuals or SpO2 timestamps.
import { listDays, listSpo2, saveActualDay, saveSpo2 } from './db.ts';
import { SEED_TRIP } from './seedPlanned.ts';

import { SEED_ACTUAL_DAYS, SEED_SPO2, seedActualsToApply } from './core/seedLeadvilleData.ts';
export { SEED_ACTUAL_DAYS, SEED_SPO2, seedActualsToApply };

let seeding: Promise<void> | null = null;
export function ensureSeedLeadville(): Promise<void> {
  if (!seeding) seeding = (async () => {
    const actual = await listDays('actual');
    for (const d of seedActualsToApply(actual)) {
      if (!d.date) continue;
      await saveActualDay({
        id: `seed-actual-${d.date}`, tripId: SEED_TRIP.id, kind: 'actual',
        date: d.date, label: d.label || '', activity: '',
        sleepFt: d.sleepFt ?? null, maxFt: d.maxFt ?? null,
        exertion: 1, hours: 8, source: d.source || 'seed-recorded', notes: d.notes || '',
      });
    }
    const spo2 = await listSpo2(5000);
    const haveTs = new Set(spo2.map(e => e.timestamp));
    for (const e of SEED_SPO2) {
      if (!haveTs.has(e.timestamp)) await saveSpo2(e);
    }
  })().catch(() => { seeding = null; });
  return seeding;
}
