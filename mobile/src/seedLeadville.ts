// Seed recorded Leadville history (Dec 11-14, 2026) + the 12 SpO2 readings
// from the PWA seed (../seed-data.json, spo2-leadville-log.csv) so the
// Graph tab shows real recorded history on first open, not just plan.
// Idempotent: only fills dates/timestamps that have nothing recorded yet,
// so Mark's own later edits are never overwritten.
import { listDays, listSpo2, saveActualDay, saveSpo2 } from './db.ts';
import { SEED_TRIP } from './seedPlanned.ts';

import { SEED_ACTUAL_DAYS, SEED_SPO2 } from './core/seedLeadvilleData.ts';
export { SEED_ACTUAL_DAYS, SEED_SPO2 };

let seeding: Promise<void> | null = null;
export function ensureSeedLeadville(): Promise<void> {
  if (!seeding) seeding = (async () => {
    const actual = await listDays('actual');
    const haveDates = new Set(actual.map(d => d.date));
    for (const d of SEED_ACTUAL_DAYS) {
      if (!d.date || haveDates.has(d.date)) continue;
      await saveActualDay({
        id: `seed-actual-${d.date}`, tripId: SEED_TRIP.id, kind: 'actual',
        date: d.date, label: d.label || '', activity: '',
        sleepFt: d.sleepFt ?? null, maxFt: d.maxFt ?? null,
        exertion: 1, hours: 8, source: 'seed-leadville', notes: d.notes || '',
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
