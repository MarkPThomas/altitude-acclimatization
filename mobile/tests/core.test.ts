// Core logic tests. Run: npm test  (Node >= 22.6 type-stripping; the core
// uses erasable TS syntax only, so the real src/core files run as-is.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, tauAt, sleepingAllowance, piQuality, DEFAULT_PARAMS } from '../src/core/model.ts';
import { formatAltitudeFt, altitudeInputToFt, toggleUnitSystem } from '../src/core/units.ts';
import { scoreCheckin, cleanAnswers, dueCheckins, itemsForContext } from '../src/core/checkins.ts';
import { mergePlannedActual, modelForDays, normalizeDay } from '../src/core/trips.ts';
import { pressureToAltitudeM, seaLevelPressureForAltitude } from '../src/core/altimeter.ts';
import { summarizeDay, type TrackPoint } from '../src/core/track.ts';

test('model: first day AA_eff = sleep, SA/CA from compressor', () => {
  const [r] = simulate([{ sleepFt: 10152, maxFt: 10152 }]);
  assert.equal(r.aaEffectiveFt, 10152);
  assert.ok(Math.abs(r.saFt - (10000 + 10000 * Math.log(1 + 10152 / 10000))) < 1e-9);
  assert.equal(r.caFt, r.saFt + DEFAULT_PARAMS.deltaCA_ft);
  assert.equal(r.correctedDecay, true);
});

test('model: repeated same sleep acclimatizes (AA_eff rises toward sleep+climb gain)', () => {
  const rows = simulate(Array.from({ length: 7 }, () => ({ sleepFt: 14000, maxFt: 16000 })));
  assert.ok(rows[6].aaEffectiveFt > rows[0].aaEffectiveFt);
  assert.equal(rows[6].daysAtCurrent, 7);
  const legacy = simulate(Array.from({ length: 7 }, () => ({ sleepFt: 14000, maxFt: 16000 })),
    { correctedDecay: false });
  assert.notEqual(legacy[6].aaEffectiveFt, rows[6].aaEffectiveFt);
});

test('tau bands interpolate and clamp above 16000 ft', () => {
  assert.deepEqual(tauAt(0), { tau1: 5, tau2: 40 });
  assert.deepEqual(tauAt(20000), { tau1: 11, tau2: 80 });
  assert.equal(piQuality(2.1), 'suspect');
  assert.equal(piQuality(5.2), 'good');
  assert.equal(piQuality(null), 'unknown');
  assert.ok(sleepingAllowance(0) === 10000);
});

test('units: format + input round-trip, toggle', () => {
  assert.equal(formatAltitudeFt(10152, 'imperial'), '10,152 ft');
  assert.equal(formatAltitudeFt(10152, 'si'), '3,094 m');
  assert.equal(altitudeInputToFt(3094, 'si'), 10151);
  assert.equal(toggleUnitSystem('si'), 'imperial');
  assert.equal(formatAltitudeFt(null, 'si'), '–');
});

test('checkins: composite excludes exertion, context items differ', () => {
  assert.ok(itemsForContext('morning').some(i => i.key === 'sleepQuality'));
  assert.ok(!itemsForContext('midday').some(i => i.key === 'sleepQuality'));
  const s = scoreCheckin({ headache: 2, fatigue: 4, exertion: 5 }, 'evening');
  assert.equal(s.composite, 3); // (2+4)/2, exertion excluded
  assert.equal(s.answered, 3);
  assert.deepEqual(cleanAnswers({ headache: 9, mood: 1 }, 'morning'), { mood: 1 });
  const due = dueCheckins({ now: new Date(2026, 11, 15, 8, 0), checkins: [] });
  assert.equal(due[0].status, 'due');
  assert.equal(due[1].status, 'upcoming');
});

test('trips: actual overrides planned in merge, model runs on merged', () => {
  const planned = [normalizeDay({ id: 'p1', date: '2026-12-15', label: 'Leadville', sleepFt: 10152, maxFt: 14000, kind: 'planned' })];
  const actual = [normalizeDay({ id: 'a1', date: '2026-12-15', sleepFt: 10152, maxFt: 12300, kind: 'actual', source: 'phone' })];
  const merged = mergePlannedActual(planned, actual);
  assert.equal(merged[0].maxFt, 12300);
  assert.equal(merged[0].plannedMaxFt, 14000);
  assert.equal(modelForDays(merged)[0].date, '2026-12-15');
});

test('altimeter: ISA formula + QNH calibration inverse', () => {
  assert.ok(Math.abs((pressureToAltitudeM(1013.25) ?? -1)) < 1e-9);
  const alt = pressureToAltitudeM(700) ?? 0;
  assert.ok(alt > 2900 && alt < 3100, `700 hPa -> ${alt} m`);
  const qnh = seaLevelPressureForAltitude(700, alt) ?? 0;
  assert.ok(Math.abs(qnh - 1013.25) < 0.01);
  assert.equal(pressureToAltitudeM(0), null);
});

test('track: day max ignores single spike, sleep from night window', () => {
  const base = new Date(2026, 11, 15, 10, 0).getTime();
  const mk = (min: number, altM: number): TrackPoint => ({
    ts: base + min * 60000, lat: 39.25, lon: -106.29, gpsAltM: altM,
    altAccuracyM: 5, accuracyM: 5, pressureHpa: null, baroAltM: null, source: 'foreground',
  });
  const pts = [mk(0, 3094), mk(30, 3400), mk(60, 3750), mk(61, 5000), // spike
    mk(90, 3750), mk(120, 3400), mk(180, 3094),
    mk(13 * 60, 3094), mk(14 * 60, 3096), mk(15 * 60, 3092)]; // 23:00, 00:00(+1d? no: 10+15=25->01:00 next day)
  const s = summarizeDay(pts, '2026-12-15');
  assert.ok((s.maxAltM ?? 0) < 3900, `max ${s.maxAltM} should ignore 5000 spike`);
  assert.equal(s.sleepMethod, 'night-window');
  assert.ok(Math.abs((s.sleepAltM ?? 0) - 3094) <= 2);
  assert.ok((s.maxFt ?? 0) > 12000);
});
