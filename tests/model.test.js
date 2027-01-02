import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, tauAt, sleepingAllowance, climbAllowance, piQuality,
         daytimeMaxCeiling, nextSleepCeiling, ftToM, mToFt } from '../model.js';
import { memoryStore, entriesToCsv, parseCsv, normalizeEntry } from '../store.js';
import seed from '../seed-data.json' with { type: 'json' };

const near = (a, b, tol = 2) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b}`);
// Sheet Itinerary-g rows 23-25: sleep 0/10152/10152, max 10152 each, X=1, t=8
const sheetDays = [{sleepFt:0,maxFt:10152},{sleepFt:10152,maxFt:10152},{sleepFt:10152,maxFt:10152}];

test('legacy EXP(-B/tau) reproduces sheet sample values', () => {
  const r = simulate(sheetDays, { correctedDecay: false });
  near(r[0].aaEffectiveFt, 0); near(r[0].dAA_ft, 503); near(r[0].saFt, 10000); near(r[0].caFt, 14000);
  near(r[1].aaEffectiveFt, 1556); near(r[1].dAA_ft, 1309); near(r[1].saFt, 11446);
  near(r[1].acuteFt, 2147); near(r[1].retainedFt, 966); near(r[1].tau1, 8.076, .01); near(r[1].tau2, 65.38, .01);
  near(r[2].aaEffectiveFt, 3194); near(r[2].dAA_ft, 1243); near(r[2].saFt, 12772); near(r[2].wAcute, .781, .002);
});
test('corrected EXP(-1/tau) is default and decays slower than legacy on repeat days', () => {
  const c = simulate(sheetDays), l = simulate(sheetDays, { correctedDecay: false });
  assert.equal(c[2].correctedDecay, true);
  assert.ok(c[2].wAcute > l[2].wAcute);            // exp(-1/tau) > exp(-2/tau)
  near(c[2].wAcute, Math.exp(-1 / c[2].tau1), 1e-9);
  near(c[1].aaEffectiveFt, l[1].aaEffectiveFt);    // B=1 on first repeat: identical
});
test('tau interpolation and clamp', () => {
  assert.deepEqual(tauAt(0), { tau1: 5, tau2: 40 });
  near(tauAt(10152).tau1, 8.076, .01); near(tauAt(10152).tau2, 65.38, .01);
  assert.deepEqual(tauAt(20000), { tau1: 11, tau2: 80 });
});
test('SA/CA compressor', () => { near(sleepingAllowance(0), 10000); near(climbAllowance(0), 14000);
  assert.ok(sleepingAllowance(20000) < 21000); });
test('guidance ceilings', () => {
  assert.equal(daytimeMaxCeiling(16000, 'standard'), 19000);
  assert.equal(daytimeMaxCeiling(16000, 'conservative'), 18000);
  assert.equal(nextSleepCeiling(16000, 'standard'), 16750);
  assert.equal(nextSleepCeiling(16000, 'conservative'), 16400);
});
test('PI quality flag <3 suspect', () => {
  assert.equal(piQuality(2.1), 'suspect'); assert.equal(piQuality(3), 'good');
  assert.equal(piQuality(5.3), 'good'); assert.equal(piQuality(null), 'unknown');
});
test('units + entry normalization', () => {
  near(ftToM(10000), 3048, .1); near(mToFt(3048), 10000, 1);
  const e = normalizeEntry({ altitudeM: '3048', spo2: '91' });
  assert.equal(e.altitudeFt, 10000); assert.equal(e.spo2, 91); assert.ok(e.id);
});
test('memory store CRUD + CSV roundtrip', async () => {
  const s = memoryStore();
  await s.put(normalizeEntry({ id: 'a', timestamp: '2026-12-14T13:41', spo2: 91, pi: 5.2, notes: 'x, "y"' }));
  assert.equal((await s.all()).length, 1);
  const back = parseCsv(entriesToCsv(await s.all()));
  assert.equal(back[0].notes, 'x, "y"'); assert.equal(back[0].spo2, '91');
  await s.remove('a'); assert.equal((await s.all()).length, 0);
});
test('seed data: 48 rows through Jan 2, suspect PI present', () => {
  assert.equal(seed.length, 48);
  assert.equal(seed.at(-1).spo2, 98); assert.equal(seed.at(-1).pi, 3.8);
  assert.equal(seed.at(-1).hr, 65); assert.equal(seed.at(-1).altitudeM, 1500);
  assert.ok(seed.some(e => piQuality(e.pi) === 'suspect'));
});
test('descent: AA effective falls but retained stays above acute', () => {
  const days = [...Array(6)].map(() => ({ sleepFt: 14000, maxFt: 14000 }))
    .concat([{ sleepFt: 0, maxFt: 0 }, { sleepFt: 0, maxFt: 0 }]);
  const r = simulate(days);
  assert.ok(r.at(-1).aaEffectiveFt < r[5].aaEffectiveFt);
  assert.ok(r.at(-1).retainedFt > r.at(-1).acuteFt);
});
