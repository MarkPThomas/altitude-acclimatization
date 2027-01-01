import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_ACTUAL_DAYS, seedActualsToApply } from '../seed-actuals.js';
import { mergePlannedActual, modelForDays } from '../trips.js';
import tripsSeed from '../trips-seed.json' with { type: 'json' };

test('SF->now seed: Dec 1-Jan 1 values, assumed/estimate labeled', () => {
  assert.equal(SEED_ACTUAL_DAYS.length, 32);
  assert.equal(SEED_ACTUAL_DAYS[0].date, '2026-12-01');
  assert.equal(SEED_ACTUAL_DAYS.at(-1).date, '2027-01-01');
  for (const d of SEED_ACTUAL_DAYS.slice(0, 10)) {
    assert.deepEqual([d.sleepFt, d.maxFt, d.source], [50, 50, 'seed-assumed']);
    assert.match(d.notes, /Assumed home baseline/);
  }
  const by = Object.fromEntries(SEED_ACTUAL_DAYS.map(d => [d.date, d]));
  assert.deepEqual([by['2026-12-11'].sleepFt, by['2026-12-11'].maxFt], [5280, 5280]);
  assert.match(by['2026-12-11'].notes, /cabin altitude excluded/);
  assert.deepEqual([by['2026-12-12'].sleepFt, by['2026-12-12'].maxFt], [10152, 11318]);
  assert.deepEqual([by['2026-12-13'].sleepFt, by['2026-12-13'].maxFt, by['2026-12-13'].source],
    [10152, 10400, 'seed-estimate']);
  assert.deepEqual([by['2026-12-14'].sleepFt, by['2026-12-15'].maxFt], [10152, 10152]);
  assert.deepEqual([by['2026-12-16'].sleepFt, by['2026-12-16'].maxFt, by['2026-12-16'].maxSource], [5280, 11318, 'seed-assumed']);
  assert.deepEqual([by['2026-12-17'].sleepFt, by['2026-12-17'].source], [9350, 'seed-assumed']);
  assert.deepEqual([by['2026-12-18'].sleepFt, by['2026-12-18'].maxFt, by['2026-12-18'].highpointLabel],
    [9350, 9895, 'El Panecillo']);
  // Dec 19 max unrecorded: Quito floor only, never the planned traverse.
  assert.deepEqual([by['2026-12-19'].sleepFt, by['2026-12-19'].maxFt, by['2026-12-19'].maxSource],
    [9350, 9350, 'seed-assumed']);
  assert.match(by['2026-12-19'].notes, /max not recorded/);
  assert.deepEqual([by['2026-12-20'].sleepFt, by['2026-12-20'].maxFt, by['2026-12-20'].highpointLabel],
    [9350, 15413, 'Rucu Pichincha']);
  assert.deepEqual([by['2026-12-21'].sleepFt, by['2026-12-21'].maxFt, by['2026-12-21'].highpointLabel],
    [10168, 15223, 'Rumiñahui']);
  assert.deepEqual([by['2026-12-22'].sleepFt, by['2026-12-22'].maxFt], [10168, 15708]);
  assert.deepEqual([by['2026-12-23'].sleepFt, by['2026-12-23'].maxFt], [15500, 15500]);
  assert.deepEqual([by['2026-12-24'].sleepFt, by['2026-12-24'].maxFt, by['2026-12-24'].highpointLabel],
    [7218, 16818, 'Iliniza Norte']);
  assert.deepEqual([by['2026-12-25'].sleepFt, by['2026-12-25'].maxFt], [15092, 15092]);
  assert.deepEqual([by['2026-12-26'].sleepFt, by['2026-12-26'].maxFt, by['2026-12-26'].highpointLabel],
    [10827, 18996, 'Cayambe']); // Papallacta 3,300 m, corrected from planned 10,168
  assert.deepEqual([by['2026-12-27'].sleepFt, by['2026-12-27'].maxFt], [10827, 10827]);
  assert.deepEqual([by['2026-12-28'].sleepFt, by['2026-12-28'].source],
    [15580, 'seed-assumed']); // Antisana Camp from plan, not recorded
  assert.deepEqual([by['2026-12-29'].sleepFt, by['2026-12-29'].maxFt,
    by['2026-12-29'].highpointLabel], [7218, 18891, 'Antisana']);
  assert.deepEqual([by['2026-12-30'].sleepFt, by['2026-12-30'].maxFt], [7218, 7218]);
  assert.deepEqual([by['2026-12-31'].sleepFt, by['2026-12-31'].maxFt, by['2026-12-31'].highpointLabel], [15958, 19347, 'Cotopaxi']);
  assert.match(by['2026-12-31'].notes, /11:30 PM.*Serhiy and Franklin/);
  assert.deepEqual([by['2027-01-01'].sleepFt, by['2027-01-01'].maxFt, by['2027-01-01'].source], [5965, 19347, 'seed-assumed']); // Baños planned
  // trips-seed.json carries the same actuals for a fresh load.
  const trip = tripsSeed.trips.find(t => t.id === 'south-america-2026-27');
  assert.deepEqual(trip.actualDays.map(d => [d.date, d.sleepFt, d.maxFt]),
    SEED_ACTUAL_DAYS.map(d => [d.date, d.sleepFt, d.maxFt]));
});

test('seed apply is idempotent and never overwrites a manual log', () => {
  assert.equal(seedActualsToApply([]).length, 32);
  assert.deepEqual(seedActualsToApply(SEED_ACTUAL_DAYS), []);
  const manual = [{ id: 'manual-1', date: '2026-12-13', sleepFt: 10152, maxFt: 10600 }];
  const apply = seedActualsToApply(manual);
  assert.equal(apply.length, 31);
  assert.ok(!apply.some(d => d.date === '2026-12-13'));
  // Earlier seed row (old Dec 11 5,000 ft) upgrades; identical seed does not.
  const stale = [{ ...SEED_ACTUAL_DAYS[10], sleepFt: 5000, maxFt: 5000 }];
  assert.deepEqual(seedActualsToApply(stale).filter(d => d.date === '2026-12-11')
    .map(d => d.sleepFt), [5280]);
});

test('past SA/CA compute from home baseline through Leadville', () => {
  const planned = tripsSeed.trips.find(t => t.id === 'south-america-2026-27').plannedDays;
  const merged = mergePlannedActual(planned, SEED_ACTUAL_DAYS);
  assert.equal(merged[0].date, '2026-12-01'); // pre-trip actuals lead
  const rows = modelForDays(merged);
  const dec15 = rows.find(r => r.date === '2026-12-17');
  const dec10 = rows.find(r => r.date === '2026-12-10');
  assert.ok(dec10.saFt < 11000); // home baseline: SA near To floor
  assert.ok(dec15.saFt > dec10.saFt && dec15.caFt === dec15.saFt + 4000);
  assert.ok(dec15.aaEffectiveFt > 0 && dec15.aaEffectiveFt < 10152);
});
