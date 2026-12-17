import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs';
import { plannedTripName, datedTripName, viewerTrips, currentTrips,
  startCurrentTrip, completeTrip, migrateTrips, buildTrip, renameTrip } from '../trips.js';
const seed = JSON.parse(fs.readFileSync(new URL('../trips-seed.json', import.meta.url)));

test('naming: planned undated, current/completed dated', () => {
  assert.equal(plannedTripName('South America Dec 2026–Jan 2027 (Ecuador + Aconcagua)'),
    'South America (Ecuador + Aconcagua)');
  assert.equal(datedTripName('South America (Ecuador + Aconcagua)', '2026-12-11', '2027-01-24'),
    'South America Dec 2026–Jan 2027 (Ecuador + Aconcagua)');
  assert.equal(plannedTripName('Kilimanjaro 2027'), 'Kilimanjaro');
});

test('seed audit: viewer planned/completed only, current separate copy', () => {
  const view = viewerTrips(seed.trips, 'south-america-2026-27');
  assert.ok(!view.some(t => t.id === 'south-america-2026-27'));
  // Planned South America original is deduped out while its current
  // copy exists; California is a simulation, not planned.
  assert.deepEqual(view.map(t => t.kind),
    ['completed','completed','completed','simulation','completed']);
  assert.ok(!view.some(t => t.id === 'south-america-planned'));
  const done = Object.fromEntries(view.filter(t=>t.kind==='completed').map(t=>[t.id,t]));
  assert.equal(done.denali.name, 'Denali 2008-06-01');
  assert.equal(done['mexico-orizaba'].name, 'Mexico / Pico de Orizaba 2022-11-14');
  assert.equal(done.peru.name, 'Peru 2023-06-21');
  assert.equal(done.africa.name, 'Africa 2024-07-08');
  for (const t of Object.values(done)) {
    assert.equal(t.plannedDays[0].date, t.startDate, t.id);
    assert.equal(t.plannedDays.at(-1).date, t.endDate, t.id);
  }
  assert.equal(view.find(t=>t.id==='ca14ers').kind, 'simulation');
  assert.equal(view.find(t=>t.id==='ca14ers').name, 'California 14ers');
  assert.ok(view.filter(t=>t.kind==='planned' || t.kind==='simulation')
    .every(t => !/\b(19|20)\d{2}\b/.test(t.name)));
  const cur = currentTrips(seed.trips);
  assert.equal(cur.length, 1);
  assert.equal(cur[0].basedOnTripId, 'south-america-planned');
  assert.match(cur[0].name, /Dec 2026–Jan 2027/);
  const planned = seed.trips.find(t => t.id === 'south-america-planned');
  assert.equal(planned.actualDays, undefined);
  assert.ok(planned.plannedDays.every(d => d.tripId === planned.id));
  assert.ok(cur[0].plannedDays.every(d => d.tripId === cur[0].id && d.basedOnDayId));
});

test('planned -> current copy -> completed flow, original untouched', () => {
  const planned = { id: 'p', name: 'Andes', kind: 'planned', startDate: '2027-01-01', endDate: '2027-01-03' };
  const pDays = [{ id: 'd1', tripId: 'p', kind: 'planned', date: '2027-01-01', sleepFt: 9000, maxFt: 9000 }];
  const { trip: cur, days } = startCurrentTrip(planned, pDays);
  assert.notEqual(cur.id, 'p'); assert.equal(cur.kind, 'current');
  assert.equal(cur.basedOnTripId, 'p'); assert.match(cur.name, /Jan 2027/);
  assert.equal(days[0].tripId, cur.id); assert.notEqual(days[0].id, 'd1');
  assert.equal(pDays[0].tripId, 'p');
  assert.equal(viewerTrips([planned, cur], cur.id).length, 0); // deduped
  const { trip: done } = completeTrip(cur, days, '2027-01-03');
  assert.equal(done.kind, 'completed'); assert.equal(done.id, cur.id);
  assert.equal(viewerTrips([planned, done], null).length, 1); // deduped
});

test('legacy current-planned migrates to planned original + current copy', () => {
  const trips = [{ id: 'sa', name: 'South America Dec 2026–Jan 2027', kind: 'current-planned',
    startDate: '2026-12-11', endDate: '2027-01-24' },
    { id: 'denali', name: 'Denali (workbook Denali-g)', kind: 'prior' }];
  const days = [{ id: 'pd', tripId: 'sa', kind: 'planned', date: '2026-12-11', sleepFt: 5280 },
                { id: 'ad', tripId: 'sa', kind: 'actual', date: '2026-12-11', sleepFt: 5280 }];
  const m = migrateTrips(trips, days, 'sa');
  const planned = m.trips.find(t => t.id === 'sa-planned');
  const cur = m.trips.find(t => t.id === 'sa');
  assert.equal(planned.kind, 'planned'); assert.equal(planned.name, 'South America');
  assert.equal(cur.kind, 'current'); assert.equal(cur.basedOnTripId, 'sa-planned');
  assert.ok(m.days.some(d => d.id === 'pd' && d.tripId === 'sa-planned'));
  assert.ok(m.days.some(d => d.tripId === 'sa' && d.kind === 'planned' && d.basedOnDayId === 'pd'));
  assert.equal(m.trips.find(t => t.id === 'denali').name, 'Denali 2008-06-01');
  assert.equal(m.trips.find(t => t.id === 'denali').kind, 'completed');
  // idempotent on migrated state
  const all = [planned, cur, m.trips.find(t => t.id === 'denali')];
  assert.equal(migrateTrips(all, [...days, ...m.days], 'sa').trips.length, 0);
});

test('builder/rename enforce planned-undated', () => {
  const { trip } = buildTrip({ name: 'Kilimanjaro 2027', rows: [{ date: '2027-02-01', sleepFt: 9000 }] });
  assert.equal(trip.name, 'Kilimanjaro'); assert.equal(trip.kind, 'planned');
  assert.equal(renameTrip(trip, { name: 'Kili Feb 2027' }).name, 'Kili');
});

test('app wiring: viewer excludes current, start copies, complete returns', () => {
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(app, /viewerTrips\(trips, currentTripId\)/);
  assert.match(app, /startCurrentTrip\(source/);
  assert.match(app, /completeTrip\(trip/);
  assert.doesNotMatch(app, /currentTripId = viewerTripId/);
  assert.match(html, /<label>Trips<\/label>/);
  assert.match(html, /id="current-trip-complete"/);
});

test('legacy planned seed profiles migrate to completed dated actuals', () => {
  const trips = ['denali','peru','mexico-orizaba','africa','ca14ers'].map(id =>
    ({ id, name: id, kind: 'planned', startDate: null, endDate: null }));
  const days = trips.map(t => ({ id: t.id+'-d1', tripId: t.id, kind: 'prior',
    dayIndex: 1, date: null, sleepFt: 5000 }));
  const m = migrateTrips(trips, days, null);
  assert.equal(m.trips.length, 5);
  assert.ok(m.trips.filter(t => t.id !== 'ca14ers')
    .every(t => t.kind === 'completed' && / \d{4}-\d{2}-\d{2}$/.test(t.name)));
  assert.equal(m.trips.find(t => t.id === 'ca14ers').kind, 'simulation');
  assert.equal(m.days.length, 4);
  assert.ok(m.days.every(d => d.date));
  const all = trips.map(t => m.trips.find(x=>x.id===t.id) || t);
  const allDays = days.map(d => m.days.find(x=>x.id===d.id) || d);
  assert.deepEqual(migrateTrips(all, allDays, null), { trips: [], days: [] });
});
