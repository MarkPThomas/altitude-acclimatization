// Duplicated trip instance (Mark, Dec 17 04:30): original plan immutable,
// copy updated day-by-day with actuals, curves recalculated from copy,
// no old planned overlay; HR/HRV/SpO2 seed catch-up through Jan 1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergePlannedActual, warpedTripModel, normalizeDay } from '../trips.js';
import { dayNodes, buildDayDetail } from '../chart.js';
import { SEED_GARMIN_CHECKINS } from '../seed-garmin.js';

test('instance: past actual-updated, future planned, original untouched', () => {
  const planned = [
    ['2026-12-12', 10152, 10152], ['2026-12-13', 10152, 14000],
    ['2026-12-20', 9350, 15459]].map(([date, sleepFt, maxFt], i) =>
    normalizeDay({ id: `ip${i}`, date, sleepFt, maxFt, kind: 'planned' }));
  const before = JSON.stringify(planned);
  const actual = [normalizeDay({ id: 'ia1', date: '2026-12-13',
    sleepFt: 10152, maxFt: 10400, kind: 'actual', source: 'phone' })];
  const origToday = mergePlannedActual.today;
  mergePlannedActual.today = () => '2026-12-17';
  try {
    const m = mergePlannedActual(planned, actual);
    assert.equal(JSON.stringify(planned), before); // original plan immutable
    const d13 = m.find(d => d.date === '2026-12-13');
    assert.deepEqual([d13.instanceSleepFt, d13.instanceMaxFt], [10152, 10400]);
    assert.equal(d13.plannedMaxFt, 14000); // stored, not drawn
    const d20 = m.find(d => d.date === '2026-12-20');
    assert.deepEqual([d20.instanceSleepFt, d20.instanceMaxFt], [9350, 15459]);
    const nodes = dayNodes(m, { today: '2026-12-17' });
    assert.ok(nodes.every(n => n.primary));
    assert.ok(!nodes.some(n => n.valueFt === 14000)); // old planned node gone
    assert.equal(nodes.find(n => n.date === '2026-12-20' && n.series === 'sleep').kind, 'planned');
    const detail = buildDayDetail(d13, { today: '2026-12-17' }).lines.join('\n');
    assert.doesNotMatch(detail, /planned 14,000|Original planned/);
    // Curves recalculated from instance inputs, not original plan inputs.
    const { inputs, warpedModel, plannedModel } = warpedTripModel(m, '2026-12-17');
    assert.equal(inputs[1].maxFt, 10400);
    assert.notEqual(warpedModel[1].caFt, plannedModel[1].caFt);
  } finally { mergePlannedActual.today = origToday; }
});

test('chart source draws no planned overlay / faint original curves', () => {
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  assert.doesNotMatch(chart, /line\(merged\.map\(r => r\.planned(Max|Sleep)Ft\)/);
  assert.doesNotMatch(chart, /align\(overlay\.plannedModel|align\(plannedModel/);
  assert.doesNotMatch(chart, /Original planned SA/);
});

test('data catch-up: SpO2/HR spot + Garmin RHR/HRV through Jan 2', () => {
  const seed = JSON.parse(readFileSync(new URL('../seed-data.json', import.meta.url), 'utf8'));
  assert.equal(seed.length, 47);
  const last = seed.at(-1);
  assert.deepEqual([last.datetimeLabel, last.spo2, last.hr, last.pi],
    ['2027-01-01 06:45', 85, 85, 1.2]);
  const d16 = seed.find(r => r.datetimeLabel === '2026-12-16 10:22');
  assert.deepEqual([d16.spo2, d16.hr, d16.pi], [93, 101, 3.6]);
  assert.ok(seed.every(r => r.spo2 != null && r.hr != null && r.pi != null));
  assert.deepEqual(SEED_GARMIN_CHECKINS.map(c =>
    [c.date, c.overnightRestingHrBpm, c.overnightHrvMs]), [
    ['2026-12-10', 54, 40], ['2026-12-11', 53, 45], ['2026-12-12', 52, 52],
    ['2026-12-13', 55, 39], ['2026-12-14', 61, 31], ['2026-12-15', 56, 34],
    ['2026-12-16', 54, 42], ['2026-12-18', 58, 41], ['2026-12-19', 54, 36],
    ['2026-12-20', 51, 49], ['2026-12-21', 56, 38], ['2026-12-22', 57, 33],
    ['2026-12-23', 54, 48], ['2026-12-24', 59, 35],
    ['2026-12-25', 53, 49], ['2026-12-26', 59, null],
    ['2026-12-27', 55, 40], ['2026-12-28', 53, 48], ['2026-12-29', 59, null],
    ['2026-12-30', 54, 48], ['2026-12-31', 48, 62], ['2027-01-01', 56, 24],
    ['2027-01-02', 50, 51]]);
  assert.ok(SEED_GARMIN_CHECKINS.every(c => !Object.keys(c.answers || {}).length));
});

test('exertion removed everywhere (Dec 17): form, check-in, model, export', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /Exertion X|name="exertion"|Exertion today/);
  const { CHECKIN_ITEMS, checkinsToCsv, normalizeCheckin } = await import('../checkins.js');
  assert.ok(!CHECKIN_ITEMS.some(i => i.key === 'exertion'));
  const csv = checkinsToCsv([normalizeCheckin({ date: '2026-12-17',
    context: 'evening', answers: { headache: 2, exertion: 5 } })]);
  assert.doesNotMatch(csv, /exertion/);
  const { normalizeDay: nd, exportBundle } = await import('../trips.js');
  const day = nd({ id: 'x', date: '2026-12-17', sleepFt: 9350, exertion: 3 });
  assert.ok(!('exertion' in day));
  assert.doesNotMatch(JSON.stringify(exportBundle({ days: [day] })), /exertion/);
  const { simulate } = await import('../model.js');
  assert.ok(!('exertion' in simulate([{ sleepFt: 9350, maxFt: 9350, exertion: 3 }])[0]));
});
