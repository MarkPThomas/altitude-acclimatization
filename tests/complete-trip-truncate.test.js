import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs';
import { completeTrip } from '../trips.js';

const trip = { id: 'sa', name: 'South America Dec 2026–Jan 2027 (Ecuador + Aconcagua)',
  kind: 'current', startDate: '2026-12-11', endDate: '2027-01-24' };
const days = [
  { id: 'a1', tripId: 'sa', kind: 'actual', date: '2026-12-16', sleepFt: 5280 },
  { id: 'a2', tripId: 'sa', kind: 'actual', date: '2026-12-17', sleepFt: 9350 },
  { id: 'p1', tripId: 'sa', kind: 'planned', date: '2026-12-17', sleepFt: 9350 },
  { id: 'p2', tripId: 'sa', kind: 'planned', date: '2026-12-18', sleepFt: 9350 },
  { id: 'p3', tripId: 'sa', kind: 'planned', date: '2027-01-24', sleepFt: 50 },
];

test('complete truncates at today: actuals kept, future planned removed', () => {
  const { trip: done, days: kept, removedDays } = completeTrip(trip, days, '2026-12-17');
  assert.equal(done.kind, 'completed');
  assert.equal(done.endDate, '2026-12-17');
  assert.equal(done.name, 'South America Dec 2026 (Ecuador + Aconcagua)');
  assert.deepEqual(kept.map(d => d.id), ['a1', 'a2', 'p1']);
  assert.deepEqual(removedDays.map(d => d.id), ['p2', 'p3']);
});

test('complete after planned end keeps planned end, removes nothing', () => {
  const { trip: done, removedDays } = completeTrip(trip, days, '2027-02-01');
  assert.equal(done.endDate, '2027-01-24');
  assert.equal(removedDays.length, 0);
});

test('embedded seed day lists truncate too', () => {
  const seeded = { ...trip, plannedDays: days.filter(d => d.kind === 'planned'),
    actualDays: days.filter(d => d.kind === 'actual') };
  const { trip: done } = completeTrip(seeded, days, '2026-12-17');
  assert.deepEqual(done.plannedDays.map(d => d.id), ['p1']);
  assert.deepEqual(done.actualDays.map(d => d.id), ['a1', 'a2']);
});

test('app wiring: complete passes today and deletes removed days', () => {
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /completeTrip\(trip,\s*\n?\s*days\.filter\(d => d\.tripId === trip\.id\), localDateStr\(\)\)/);
  assert.match(app, /for \(const d of removedDays\) await store\.days\.remove\(d\.id\)/);
});

test('sw version bumped', () => {
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /altitude-app-v120/);
});
