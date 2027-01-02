import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_GARMIN_CHECKINS, seedGarminToApply } from '../seed-garmin.js';
import { normalizeCheckin, checkinsToCsv } from '../checkins.js';

test('garmin seed Dec10-16 + Dec18-Jan2 values + source', () => {
  assert.equal(SEED_GARMIN_CHECKINS.length, 23);
  const d14 = SEED_GARMIN_CHECKINS.find(c => c.date === '2026-12-14');
  assert.deepEqual([d14.overnightRestingHrBpm, d14.overnightHrvMs,
    d14.garminBodyBattery, d14.garminStress, d14.garminSleepHours,
    d14.garminSleepScore, d14.garminSpo2Avg], [61, 31, 11, 51, 4.9, 26, 84]);
  const d24 = SEED_GARMIN_CHECKINS.find(c => c.date === '2026-12-24');
  assert.deepEqual([d24.altitudeFt, d24.overnightRestingHrBpm, d24.overnightHrvMs,
    d24.garminBodyBattery, d24.garminStress, d24.garminSleepHours,
    d24.garminSleepScore, d24.garminSpo2Avg], [15500, 59, 35, 33, 37, 5.42, 44, 81]);
  assert.ok(!SEED_GARMIN_CHECKINS.some(c => c.date === '2026-12-17')); // cafe night, no HRV/sleep
  assert.ok(SEED_GARMIN_CHECKINS.every(c => c.garminSource === 'garmin-api'
    && c.context === 'morning'));
  const n = normalizeCheckin(d14);
  assert.equal(n.garminSleepScore, 26); assert.equal(n.garminSpo2Avg, 84);
  assert.match(checkinsToCsv([n]), /garminSleepHours/);
});
test('garmin seed idempotent, manual wins', () => {
  assert.equal(seedGarminToApply([]).length, 23);
  assert.deepEqual(seedGarminToApply(SEED_GARMIN_CHECKINS.map(normalizeCheckin)), []);
  const manual = normalizeCheckin({ id: 'm1', date: '2026-12-14', context: 'morning',
    answers: { headache: 2 }, garminBodyBattery: 99, garminSource: 'manual' });
  const apply = seedGarminToApply([manual]);
  const merged = apply.find(c => c.date === '2026-12-14');
  assert.equal(merged.garminBodyBattery, 99);
  assert.equal(merged.overnightHrvMs, 31);
  assert.equal(merged.answers.headache, 2);
});
