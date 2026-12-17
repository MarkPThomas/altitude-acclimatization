import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_GARMIN_CHECKINS, seedGarminToApply } from '../seed-garmin.js';
import { normalizeCheckin, checkinsToCsv } from '../checkins.js';

test('garmin seed Dec10-16 values + source', () => {
  assert.equal(SEED_GARMIN_CHECKINS.length, 7);
  const d14 = SEED_GARMIN_CHECKINS.find(c => c.date === '2026-12-14');
  assert.deepEqual([d14.overnightRestingHrBpm, d14.overnightHrvMs,
    d14.garminBodyBattery, d14.garminStress, d14.garminSleepHours,
    d14.garminSleepScore, d14.garminSpo2Avg], [61, 31, 11, 51, 4.9, 26, 84]);
  assert.ok(SEED_GARMIN_CHECKINS.every(c => c.garminSource === 'garmin-api'
    && c.context === 'morning'));
  const n = normalizeCheckin(d14);
  assert.equal(n.garminSleepScore, 26); assert.equal(n.garminSpo2Avg, 84);
  assert.match(checkinsToCsv([n]), /garminSleepHours/);
});
test('garmin seed idempotent, manual wins', () => {
  assert.equal(seedGarminToApply([]).length, 7);
  assert.deepEqual(seedGarminToApply(SEED_GARMIN_CHECKINS.map(normalizeCheckin)), []);
  const manual = normalizeCheckin({ id: 'm1', date: '2026-12-14', context: 'morning',
    answers: { headache: 2 }, garminBodyBattery: 99, garminSource: 'manual' });
  const apply = seedGarminToApply([manual]);
  const merged = apply.find(c => c.date === '2026-12-14');
  assert.equal(merged.garminBodyBattery, 99);
  assert.equal(merged.overnightHrvMs, 31);
  assert.equal(merged.answers.headache, 2);
});
