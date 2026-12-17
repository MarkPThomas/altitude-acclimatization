import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKIN_ITEMS, itemsForContext, scoreCheckin, normalizeCheckin,
         normalizePromptTimes, dueCheckins, suggestedContext, altitudeForDate,
         checkinsToCsv, isCheckinCsvHeader, overlayByDate } from '../checkins.js';
import { exportBundle, parseBundle, mergePlannedActual, modelForDays } from '../trips.js';
import { parseCsv, createAppStore } from '../store.js';

const all = (ctx, v) => Object.fromEntries(itemsForContext(ctx).map(i => [i.key, v]));

test('context item sets: sleep morning-only, exertion evening-only, 1=best scales', () => {
  const keys = c => itemsForContext(c).map(i => i.key);
  assert.equal(keys('morning').length, 8);
  assert.equal(keys('midday').length, 7);
  assert.equal(keys('evening').length, 8);
  assert.ok(keys('morning').includes('sleepQuality'));
  assert.ok(!keys('midday').includes('sleepQuality') && !keys('evening').includes('sleepQuality'));
  assert.ok(keys('evening').includes('exertion'));
  assert.ok(!keys('morning').includes('exertion') && !keys('midday').includes('exertion'));
  for (const i of CHECKIN_ITEMS) assert.equal(i.scale.length, 5, i.key);
});

test('scoring: composite 1..5, exertion excluded, partial + invalid handling', () => {
  assert.equal(scoreCheckin(all('morning', 1), 'morning').composite, 1);
  assert.equal(scoreCheckin(all('morning', 5), 'morning').composite, 5);
  assert.equal(scoreCheckin(all('evening', 5), 'evening').composite100, 100);
  // Exertion is load, not symptom: max exertion + all else fine = composite 1.
  const e = { ...all('evening', 1), exertion: 5 };
  assert.equal(scoreCheckin(e, 'evening').composite, 1);
  assert.equal(scoreCheckin(e, 'evening').complete, true);
  const partial = scoreCheckin({ headache: 4, nausea: 2 }, 'midday');
  assert.equal(partial.composite, 3); assert.equal(partial.answered, 2);
  assert.equal(partial.complete, false); assert.equal(partial.worst, 4);
  assert.equal(scoreCheckin({}, 'morning').composite, null);
  // Out-of-context / out-of-range answers are dropped, not scored.
  const dirty = scoreCheckin({ headache: 3, sleepQuality: 5, cough: 9, mood: 'x' }, 'evening');
  assert.equal(dirty.answered, 1); assert.equal(dirty.composite, 3);
});

test('normalizeCheckin: date/context/altitude/note, recomputes composite', () => {
  const c = normalizeCheckin({ date: '2026-12-15', context: 'evening',
    answers: { headache: 2, exertion: 4 }, altitudeFt: '10152', note: 'windy',
    composite: 99 }); // stale composite must not survive
  assert.equal(c.composite, 2); assert.equal(c.altitudeFt, 10152);
  assert.equal(c.note, 'windy'); assert.ok(c.id);
  const flat = normalizeCheckin({ date: '2026-12-15', context: 'morning',
    headache: '3', sleepQuality: '4' }); // CSV-flat row
  assert.deepEqual(flat.answers, { headache: 3, sleepQuality: 4 });
  assert.equal(flat.composite, 3.5);
});

test('due-prompt logic: upcoming/due/missed/done, custom times, suggestion', () => {
  const at = (h, m) => new Date(2026, 11, 15, h, m);
  const st = (now, checkins = [], promptTimes) =>
    Object.fromEntries(dueCheckins({ now, checkins, promptTimes }).map(r => [r.context, r.status]));
  assert.deepEqual(st(at(6, 0)), { morning: 'upcoming', midday: 'upcoming', evening: 'upcoming' });
  assert.deepEqual(st(at(7, 30)), { morning: 'due', midday: 'upcoming', evening: 'upcoming' });
  assert.deepEqual(st(at(13, 5)), { morning: 'missed', midday: 'due', evening: 'upcoming' });
  assert.deepEqual(st(at(22, 0)), { morning: 'missed', midday: 'missed', evening: 'due' });
  const done = [{ date: '2026-12-15', context: 'morning' },
                { date: '2026-12-14', context: 'midday' }]; // yesterday does not count
  assert.deepEqual(st(at(13, 5), done), { morning: 'done', midday: 'due', evening: 'upcoming' });
  assert.equal(suggestedContext({ now: at(13, 5), checkins: done }), 'midday');
  assert.equal(suggestedContext({ now: at(6, 0) }), 'morning');
  // Configurable times + invalid falls back to defaults.
  assert.equal(st(at(8, 0), [], { morning: '09:00' }).morning, 'upcoming');
  assert.deepEqual(normalizePromptTimes({ morning: '25:99' }),
    { morning: '07:30', midday: '13:00', evening: '21:00' });
});

test('altitudeForDate: actual sleep wins over planned, trip preference, blank', () => {
  const days = [
    { tripId: 'sa', kind: 'planned', date: '2026-12-17', sleepFt: 9184, maxFt: 9184, label: 'Quito' },
    { tripId: 'sa', kind: 'actual', date: '2026-12-17', sleepFt: 9300, maxFt: 11000 },
    { tripId: 'other', kind: 'actual', date: '2026-12-18', sleepFt: 5000 }];
  assert.deepEqual(altitudeForDate(days, '2026-12-17', 'sa'),
    { altitudeFt: 9300, altitudeSource: 'actual-day sleep', label: '' });
  assert.equal(altitudeForDate(days, '2026-12-17').altitudeFt, 9300);
  assert.equal(altitudeForDate([days[0]], '2026-12-17').altitudeSource, 'planned-day sleep');
  assert.equal(altitudeForDate(days, '2026-12-19').altitudeFt, null);
});

test('export bundle v4 includes check-ins + prompt times; v2 import compat', () => {
  const checkins = [normalizeCheckin({ date: '2026-12-15', context: 'morning',
    answers: all('morning', 2) })];
  const bundle = exportBundle({ entries: [], checkins,
    promptTimes: { morning: '06:45', midday: '13:00', evening: '21:00' } });
  assert.equal(bundle.version, 4);
  const back = parseBundle(JSON.stringify(bundle));
  assert.equal(back.checkins[0].composite, 2);
  assert.equal(back.promptTimes.morning, '06:45');
  const v2 = parseBundle({ app: 'altitude-app', version: 2, entries: [{ id: 'e1' }] });
  assert.deepEqual(v2.checkins, []); assert.equal(v2.entries[0].id, 'e1');
});

test('check-ins CSV: flat item columns, header detection, roundtrip', () => {
  const c = normalizeCheckin({ date: '2026-12-15', context: 'evening',
    answers: { headache: 3, exertion: 5, mood: 2 }, altitudeFt: 10152, note: 'a, b' });
  const csv = checkinsToCsv([c]);
  assert.match(csv, /headache/); assert.match(csv, /composite/);
  const rows = parseCsv(csv);
  assert.ok(isCheckinCsvHeader(Object.keys(rows[0])));
  const back = normalizeCheckin(rows[0]);
  assert.equal(back.context, 'evening'); assert.equal(back.answers.exertion, 5);
  assert.equal(back.composite, 2.5); assert.equal(back.note, 'a, b');
  assert.equal(isCheckinCsvHeader(['id', 'timestamp', 'spo2']), false);
});

test('overlay join by date: AA merged + SpO2 + check-ins on merged days', () => {
  const merged = mergePlannedActual(
    [{ date: '2026-12-17', sleepFt: 9184, maxFt: 9184, label: 'Quito' },
     { date: '2026-12-18', sleepFt: 9184, maxFt: 12900, label: 'Quito' }],
    [{ date: '2026-12-18', sleepFt: 9184, maxFt: 11500 }]);
  const rows = overlayByDate(merged, modelForDays(merged),
    [{ timestamp: '2026-12-18T07:40', spo2: 90, pi: 5, contextCategory: 'morning' }],
    [normalizeCheckin({ date: '2026-12-18', context: 'morning', answers: { headache: 3 } }),
     normalizeCheckin({ date: '2026-12-18', context: 'evening', answers: { headache: 1 } })]);
  assert.equal(rows.length, 2);
  assert.ok(rows[1].aaEffectiveFt > 0);
  assert.equal(rows[1].spo2[0].spo2, 90);
  assert.deepEqual(rows[1].checkins.map(c => c.context), ['morning', 'evening']);
  assert.equal(rows[0].checkins.length, 0);
});

test('store: checkins + settings collections (memory fallback in Node)', async () => {
  const s = createAppStore();
  await s.checkins.put(normalizeCheckin({ id: 'c1', date: '2026-12-15',
    context: 'morning', answers: { headache: 1 } }));
  await s.settings.put({ id: 'prompt-times', promptTimes: { morning: '07:30' } });
  assert.equal((await s.checkins.all())[0].id, 'c1');
  assert.equal((await s.settings.all())[0].promptTimes.morning, '07:30');
});

test('Garmin manual morning fields normalize + CSV', () => {
  const c = normalizeCheckin({ date:'2026-12-16', context:'morning', answers:{headache:1},
    overnightHrvMs:'42', overnightRestingHrBpm:'68', garminRecoveryHours:'36',
    garminTrainingStatus:'Overreaching', garminTrainingLoad:'812', garminBodyBattery:'55',
    garminStress:'38', garminRest:'rest 6h', garminAltitudeAcclimationFt:'6500' });
  assert.equal(c.garminRecoveryHours,36); assert.equal(c.garminTrainingStatus,'Overreaching');
  assert.equal(c.garminAltitudeAcclimationFt,6500); assert.equal(c.garminSource,'manual');
  assert.match(checkinsToCsv([c]), /garminBodyBattery/);
});
