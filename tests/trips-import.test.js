import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGpx, parseTcx, parseFit } from '../importers.js';
import { mergePlannedActual, applyActivityToDay, entriesForDate,
         exportBundle, parseBundle, modelForDays, tripSummary } from '../trips.js';
import { pressureToAltitudeM, seaLevelPressureForAltitude,
         detectBarometer, readGpsAltitude } from '../altimeter.js';
import { createAppStore } from '../store.js';
import tripsSeed from '../trips-seed.json' with { type: 'json' };

const fx = n => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const near = (a, b, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b}`);

test('GPX import: altitude profile, max, duration, date', () => {
  const a = parseGpx(fx('sample.gpx').toString());
  assert.equal(a.format, 'gpx'); assert.equal(a.date, '2026-12-15');
  assert.equal(a.pointCount, 3); near(a.maxEleM, 3718.6, .1);
  near(a.maxFt, 12200, 2); near(a.durationMin, 150); assert.equal(a.profile[0].hr, 110);
});
test('TCX import: AltitudeMeters + HR', () => {
  const a = parseTcx(fx('sample.tcx').toString());
  assert.equal(a.format, 'tcx'); near(a.maxEleM, 3718.6, .1); near(a.durationMin, 150);
  assert.equal(a.profile[1].hr, 125);
});
test('FIT import: binary record msgs, enhanced_altitude scale/offset, FIT epoch', () => {
  const a = parseFit(fx('sample.fit'));
  assert.equal(a.format, 'fit'); assert.equal(a.date, '2026-12-15');
  assert.equal(a.pointCount, 3); near(a.maxEleM, 3718.6, .2);
  near(a.minEleM, 3094, .2); near(a.durationMin, 150); assert.equal(a.profile[2].hr, 130);
  assert.throws(() => parseFit(new Uint8Array([1, 2, 3])), /too small|signature/);
});
test('planned/actual merge: actual wins, planned preserved, extra actual day appended', () => {
  const planned = [{ date: '2027-12-17', sleepFt: 9184, maxFt: 9184, label: 'Quito' },
                   { date: '2027-12-18', sleepFt: 9184, maxFt: 12900, label: 'Quito' }];
  const actual = [{ date: '2027-12-18', sleepFt: 9184, maxFt: 11500, source: 'garmin' },
                  { date: '2027-12-19', sleepFt: 9184, maxFt: 15681, source: 'manual' }];
  const m = mergePlannedActual(planned, actual);
  assert.equal(m.length, 3);
  assert.equal(m[0].hasActual, false); assert.equal(m[0].maxFt, 9184);
  assert.equal(m[1].plannedMaxFt, 12900); assert.equal(m[1].actualMaxFt, 11500);
  // Future-dated actual does not overwrite the duplicated instance yet;
  // original plan preserved untouched either way.
  assert.equal(m[1].instanceMaxFt, 12900); assert.equal(m[1].maxFt, 12900);
  assert.equal(planned[1].maxFt, 12900); assert.equal(m[1].source, 'garmin');
  assert.equal(m[2].plannedSleepFt, null); assert.equal(m[2].sleepFt, 9184);
  const rows = modelForDays(m); assert.equal(rows.length, 3);
  assert.ok(rows[2].aaEffectiveFt > rows[0].aaEffectiveFt);
});
test('activity applied to day raises max only, links source', () => {
  const day = applyActivityToDay({ date: '2026-12-15', sleepFt: 10152, maxFt: 11000 },
    { id: 'a1', format: 'fit', maxFt: 12200, durationMin: 150, date: '2026-12-15' });
  assert.equal(day.maxFt, 12200); assert.equal(day.sleepFt, 10152);
  assert.equal(day.source, 'garmin'); assert.equal(day.activityId, 'a1');
  const lower = applyActivityToDay(day, { format: 'gpx', maxFt: 9000, durationMin: 60 });
  assert.equal(lower.maxFt, 12200); // never lowers a higher logged max
});
test('entries link to a day by date; bundle export/import roundtrip', () => {
  const entries = [{ id: 'e1', timestamp: '2026-12-15T13:41', spo2: 91 },
                   { id: 'e2', datetimeLabel: '2026-12-14 morning', spo2: 93 }];
  assert.deepEqual(entriesForDate(entries, '2026-12-15').map(e => e.id), ['e1']);
  const bundle = exportBundle({ entries, trips: [{ id: 't1' }], days: [{ id: 'd1' }], activities: [] });
  const back = parseBundle(JSON.stringify(bundle));
  assert.equal(back.trips[0].id, 't1'); assert.equal(back.days[0].id, 'd1');
  assert.equal(parseBundle(entries).entries.length, 2); // legacy bare array
  assert.throws(() => parseBundle('{"nope":1}'), /Unrecognized/);
});
test('seeded trips: planned SA + completed actual itineraries dated, California simulation', () => {
  const sa = tripsSeed.trips.find(t => t.id === 'south-america-2026-27');
  assert.equal(sa.plannedDays.length, 45);
  assert.equal(sa.plannedDays[0].date, '2026-12-11');
  assert.equal(sa.plannedDays.at(-1).date, '2027-01-24');
  const chimbo = sa.plannedDays.find(d => d.date === '2027-01-04');
  assert.equal(chimbo.maxFt, 20548); assert.equal(chimbo.modelLongMaxFt, 20702);
  const denali = tripsSeed.trips.find(t => t.id === 'denali');
  assert.equal(denali.kind, 'completed'); assert.equal(denali.startDate, '2008-06-01');
  assert.equal(denali.plannedDays[17].date, '2008-06-18'); // summit day 18
  assert.equal(tripSummary(denali, denali.plannedDays).maxSleepFt, 17200);
  for (const t of tripsSeed.trips) assert.ok(t.source.length > 10, t.id);
});
test('altimeter: pressure<->altitude with QNH calibration roundtrip', () => {
  near(pressureToAltitudeM(1013.25), 0, .1);
  near(pressureToAltitudeM(700), 3012, 15); // ~700 hPa ≈ 3,000 m ISA
  const qnh = seaLevelPressureForAltitude(700, 3094); // calibrate at Leadville-ish
  near(pressureToAltitudeM(700, qnh), 3094, 1);
  assert.equal(pressureToAltitudeM(0), null);
  assert.equal(detectBarometer({}).available, false); // Chrome reality
  assert.equal(detectBarometer({ Barometer: class {} }).available, true);
});
test('GPS altitude wrapper: ellipsoid value + accuracy, graceful errors', async () => {
  const fake = { getCurrentPosition: ok => ok({ coords: { altitude: 3094,
    altitudeAccuracy: 12, accuracy: 8, latitude: 39.25, longitude: -106.29 }, timestamp: 1 }) };
  const r = await readGpsAltitude(fake);
  assert.equal(r.altitudeM, 3094); assert.equal(r.altitudeAccuracyM, 12);
  await assert.rejects(readGpsAltitude(null), /not available/);
  await assert.rejects(readGpsAltitude({ getCurrentPosition: (ok, err) =>
    err({ message: 'denied', code: 1 }) }), /GPS failed/);
});
test('app store collections CRUD (memory fallback in Node)', async () => {
  const s = createAppStore();
  await s.trips.put({ id: 't1', name: 'SA' });
  await s.days.put({ id: 'd1', tripId: 't1', date: '2026-12-17', kind: 'planned' });
  await s.activities.put({ id: 'a1', format: 'fit', date: '2026-12-15' });
  assert.equal((await s.trips.all()).length, 1);
  assert.equal((await s.days.all())[0].date, '2026-12-17');
  await s.days.remove('d1'); assert.equal((await s.days.all()).length, 0);
});
