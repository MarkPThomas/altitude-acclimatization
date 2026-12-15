// Core logic tests. Run: npm test  (Node >= 22.6 type-stripping; the core
// uses erasable TS syntax only, so the real src/core files run as-is.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, tauAt, sleepingAllowance, piQuality, DEFAULT_PARAMS } from '../src/core/model.ts';
import { formatAltitudeFt, altitudeInputToFt, toggleUnitSystem } from '../src/core/units.ts';
import {
  autoSnapshotsDue, mergeCheckinSave, normalizeCheckin, normalizeSnapshotRecord,
  scoreCheckin, cleanAnswers, dueCheckins, itemsForContext, shouldPromptCheckin,
} from '../src/core/checkins.ts';
import { mergePlannedActual, modelForDays, normalizeDay } from '../src/core/trips.ts';
import { pressureToAltitudeM, seaLevelPressureForAltitude } from '../src/core/altimeter.ts';
import { autoStopSuggestion, checkinSleepAltitude, fuseSnapshot, summarizeDay, type TrackPoint } from '../src/core/track.ts';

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

test('snapshot fusion: calibrated baro wins, else GPS, else uncalibrated baro', () => {
  assert.equal(fuseSnapshot({ gpsAltM: 3100, baroAltM: 3094, qnhCalibrated: true }).altitudeM, 3094);
  assert.match(fuseSnapshot({ gpsAltM: 3100, baroAltM: 3094, qnhCalibrated: true }).source, /calibrated/);
  assert.equal(fuseSnapshot({ gpsAltM: 3100, baroAltM: 2900 }).altitudeM, 3100);
  assert.equal(fuseSnapshot({ baroAltM: 2900 }).altitudeM, 2900);
  assert.equal(fuseSnapshot({}).altitudeFt, null);
  assert.equal(fuseSnapshot({ gpsAltM: 3094 }).altitudeFt, 10151);
});

test('sleep altitude: evening check-in sets, morning confirms, planned copy ignored', () => {
  const snap = (date: string, context: string, altitudeFt: number) => ({
    date, context, altitudeFt, altitudeSource: 'check-in snapshot (GPS)' });
  // Evening beats next-morning; morning alone fills the previous night.
  assert.equal(checkinSleepAltitude(
    [snap('2026-12-15', 'evening', 10152), snap('2026-12-16', 'morning', 10180)],
    '2026-12-15')?.sleepMethod, 'evening-checkin');
  const morning = checkinSleepAltitude([snap('2026-12-16', 'morning', 10180)], '2026-12-15');
  assert.equal(morning?.sleepMethod, 'morning-checkin');
  assert.equal(morning?.sleepFt, 10180);
  // A planned altitude copied onto a check-in is not a measurement.
  assert.equal(checkinSleepAltitude(
    [{ date: '2026-12-15', context: 'evening', altitudeFt: 10152,
       altitudeSource: 'planned-day sleep' }], '2026-12-15'), null);
  assert.equal(checkinSleepAltitude([], '2026-12-15'), null);
});

test('summarizeDay: check-in sleep preferred over night-window fallback', () => {
  const base = new Date(2026, 11, 15, 10, 0).getTime();
  const mk = (min: number, altM: number): TrackPoint => ({
    ts: base + min * 60000, lat: 39.25, lon: -106.29, gpsAltM: altM,
    altAccuracyM: 5, accuracyM: 5, pressureHpa: null, baroAltM: null, source: 'foreground',
  });
  const pts = [mk(0, 3094), mk(60, 3750), mk(120, 3094),
    mk(13 * 60, 3200), mk(14 * 60, 3200), mk(15 * 60, 3200)]; // night points at wrong camp
  const checkins = [{ date: '2026-12-15', context: 'evening', altitudeFt: 10152,
    altitudeSource: 'check-in snapshot (barometer, calibrated)' }];
  const s = summarizeDay(pts, '2026-12-15', { checkins });
  assert.equal(s.sleepMethod, 'evening-checkin');
  assert.equal(s.sleepFt, 10152);
  // No track at all: snapshot alone still yields sleep altitude.
  const bare = summarizeDay([], '2026-12-15', { checkins });
  assert.equal(bare.sleepFt, 10152);
  assert.equal(bare.maxFt, 10152); // snapshot counts toward day max
});

test('auto-stop: stationary at camp suggests stopping, moving does not', () => {
  const base = new Date(2026, 11, 15, 18, 0).getTime();
  const mk = (min: number, altM: number, lat = 39.25): TrackPoint => ({
    ts: base + min * 60000, lat, lon: -106.29, gpsAltM: altM,
    altAccuracyM: 5, accuracyM: 5, pressureHpa: null, baroAltM: null, source: 'background',
  });
  const camp = [mk(0, 3400), mk(10, 3200), mk(20, 3094), mk(35, 3095), mk(50, 3093)];
  const stop = autoStopSuggestion(camp, base + 52 * 60000);
  assert.equal(stop.suggest, true);
  assert.ok((stop.stationaryForMin ?? 0) >= 30);
  const moving = [mk(0, 3094), mk(10, 3200, 39.26), mk(20, 3400, 39.27), mk(30, 3600, 39.28)];
  assert.equal(autoStopSuggestion(moving, base + 32 * 60000).suggest, false);
});

test('auto-snapshot: fires regardless of check-in, manual snapshot satisfies', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 15, h, m);
  // 08:00: morning (07:30) scheduled time passed, no snapshot -> due,
  // whether or not a feeling check-in ever happens.
  assert.deepEqual(autoSnapshotsDue({ now: at(8), checkins: [] }).map(d => d.context),
    ['morning']);
  // Manual check-in answered but NO snapshot: still due (altitude matters).
  assert.deepEqual(autoSnapshotsDue({ now: at(8), checkins: [
    { date: '2026-12-15', context: 'morning', answered: 7 }] }).map(d => d.context),
    ['morning']);
  // Manual snapshot before the scheduled time satisfies: no auto, no prompt.
  assert.deepEqual(autoSnapshotsDue({ now: at(8), checkins: [
    { date: '2026-12-15', context: 'morning', answered: 7,
      altitudeSource: 'check-in snapshot (GPS)' }] }), []);
  // Auto already captured -> no repeat.
  assert.deepEqual(autoSnapshotsDue({ now: at(8), checkins: [
    { date: '2026-12-15', context: 'morning', answered: 0,
      altitudeSource: 'auto snapshot (GPS)' }] }), []);
  // Flexible midday: a highpoint snapshot at 11:00 satisfies the 13:00 auto.
  assert.deepEqual(autoSnapshotsDue({ now: at(13, 30), snapshots: [
    { date: '2026-12-15', context: 'midday', altitudeFt: 14000 }] })
    .map(d => d.context), []); // midday satisfied; morning window expired
  // Before first prompt: nothing. Long after window: no stale backfill.
  assert.deepEqual(autoSnapshotsDue({ now: at(6), checkins: [] }), []);
  assert.deepEqual(autoSnapshotsDue({ now: at(23, 59), checkins: [] }).map(d => d.context),
    ['evening']); // 21:00 + 180 min window still open; morning/midday stale
});

test('snapshot + optional check-in merge: both timestamps kept, neither lost', () => {
  // Auto snapshot first, check-in later via notification tap.
  const auto = normalizeCheckin({
    date: '2026-12-15', context: 'evening', answers: {},
    timestamp: '2026-12-15T21:02:00.000Z',
    snapshotTimestamp: '2026-12-15T21:02:00.000Z',
    altitudeFt: 10152, altitudeSource: 'auto snapshot (GPS)' });
  assert.equal(auto.answered, 0);
  assert.equal(auto.checkinTimestamp, null);
  assert.equal(shouldPromptCheckin(auto), true); // prompt after snapshot
  const merged = mergeCheckinSave(auto, {
    date: '2026-12-15', context: 'evening',
    answers: { headache: 2, fatigue: 3 },
    timestamp: '2026-12-15T21:40:00.000Z',
    checkinTimestamp: '2026-12-15T21:40:00.000Z' });
  assert.equal(merged.answered, 2);
  assert.equal(merged.altitudeFt, 10152); // snapshot altitude preserved
  assert.equal(merged.snapshotTimestamp, '2026-12-15T21:02:00.000Z');
  assert.equal(merged.checkinTimestamp, '2026-12-15T21:40:00.000Z');
  assert.equal(shouldPromptCheckin(merged), false); // no duplicate prompt
  // Manual check-in first (no snapshot), auto snapshot merges in after.
  const manual = normalizeCheckin({
    date: '2026-12-15', context: 'morning', answers: { headache: 1 },
    timestamp: '2026-12-15T07:10:00.000Z',
    checkinTimestamp: '2026-12-15T07:10:00.000Z' });
  const merged2 = mergeCheckinSave(manual, {
    date: '2026-12-15', context: 'morning', answers: {},
    timestamp: '2026-12-15T07:31:00.000Z',
    snapshotTimestamp: '2026-12-15T07:31:00.000Z',
    altitudeFt: 10160, altitudeSource: 'auto snapshot (GPS)' });
  assert.equal(merged2.answered, 1); // answers preserved
  assert.equal(merged2.altitudeFt, 10160);
  assert.equal(merged2.checkinTimestamp, '2026-12-15T07:10:00.000Z');
  assert.equal(merged2.snapshotTimestamp, '2026-12-15T07:31:00.000Z');
  assert.equal(shouldPromptCheckin(merged2), false);
  // Due status: auto snapshot alone is not a done check-in.
  const due = dueCheckins({ now: new Date(2026, 11, 15, 21, 30), checkins: [auto] });
  const evening = due.find(d => d.context === 'evening')!;
  assert.equal(evening.snapshotCaptured, true);
  assert.equal(evening.checkinDone, false);
  assert.notEqual(evening.status, 'done');
});

test('multiple snapshots per day: highest timestamped snapshot is day max', () => {
  const snapshots = [
    normalizeSnapshotRecord({ date: '2026-12-15', context: 'morning',
      kind: 'scheduled-auto', timestamp: '2026-12-15T07:30:00',
      altitudeFt: 10152, source: 'auto snapshot (GPS)' }),
    normalizeSnapshotRecord({ date: '2026-12-15', context: 'midday',
      kind: 'highpoint', timestamp: '2026-12-15T11:05:00',
      altitudeFt: 13200, source: 'highpoint snapshot (GPS)' }),
    normalizeSnapshotRecord({ date: '2026-12-15', context: 'midday',
      kind: 'scheduled-auto', timestamp: '2026-12-15T13:01:00',
      altitudeFt: 12100, source: 'auto snapshot (GPS)' }),
    normalizeSnapshotRecord({ date: '2026-12-15', context: 'midday',
      kind: 'highpoint', timestamp: '2026-12-15T14:20:00',
      altitudeFt: 14050, source: 'highpoint snapshot (barometer, calibrated)' }),
    normalizeSnapshotRecord({ date: '2026-12-15', context: 'evening',
      kind: 'scheduled-auto', timestamp: '2026-12-15T21:00:00',
      altitudeFt: 10800, source: 'auto snapshot (GPS)' }),
  ];
  const s = summarizeDay([], '2026-12-15', { snapshots });
  assert.equal(s.maxFt, 14050);   // highest snapshot wins, whenever taken
  assert.equal(s.sleepFt, 10800); // evening auto snapshot sets sleep
  assert.equal(s.sleepMethod, 'evening-checkin');
});

test('day max from snapshots alone; session/manual max still wins when higher', () => {
  const checkins = [
    { date: '2026-12-15', context: 'morning', altitudeFt: 10152,
      altitudeSource: 'check-in snapshot (GPS)' },
    { date: '2026-12-15', context: 'midday', altitudeFt: 12300,
      altitudeSource: 'auto snapshot (GPS)' },
    { date: '2026-12-15', context: 'evening', altitudeFt: 10152,
      altitudeSource: 'check-in snapshot (GPS)' },
  ];
  const s = summarizeDay([], '2026-12-15', { checkins });
  assert.equal(s.maxFt, 12300);       // midday snapshot is the day max
  assert.equal(s.sleepFt, 10152);     // evening snapshot is sleep
  assert.equal(s.sleepMethod, 'evening-checkin');
});

import { buildGraphSeries, dayDivides, nearestIndex, priorTripAaSeries, yTicks, SERIES_EMPHASIS } from '../src/core/graph.ts';
import { PRIOR_TRIPS } from '../src/seedPriorTrips.ts';
import { SEED_ACTUAL_DAYS, SEED_SPO2, seedActualsToApply } from '../src/core/seedLeadvilleData.ts';

test('graph: recorded past, assumed gaps, projected future continues state', () => {
  const planned = [
    ['2026-12-12', 10152, 10152], ['2026-12-13', 10152, 14000],
    ['2026-12-14', 10152, 10152], ['2026-12-15', 10152, 12200],
    ['2026-12-16', 5000, 10152], ['2026-12-17', 9350, 9350],
  ].map(([date, sleepFt, maxFt], i) => normalizeDay({
    id: `gp${i}`, date, sleepFt, maxFt, kind: 'planned', label: 'Leadville' }));
  const actual = [normalizeDay({ id: 'ga1', date: '2026-12-13',
    sleepFt: 10152, maxFt: 10400, kind: 'actual', source: 'phone' })];
  const g = buildGraphSeries(mergePlannedActual(planned, actual), '2026-12-15');
  assert.equal(g.points.length, 6);
  assert.equal(g.todayIndex, 3);
  // Recorded highpoint history preserved; unlogged past day assumed.
  assert.equal(g.points[1].actualMaxFt, 10400);
  assert.equal(g.points[1].recorded, true);
  assert.equal(g.points[2].recorded, false);
  assert.equal(g.points[2].phase, 'past');
  assert.equal(g.points[4].phase, 'future');
  assert.equal(g.points[4].plannedSleepFt, 5000);
  // AA/SA/CA present past + future; CA = SA + 4000; future AA is a
  // continuation (no reset at today): Dec 17 AA still reflects Leadville.
  for (const p of g.points) {
    assert.ok(p.aaEffectiveFt != null && p.saFt != null && p.caFt != null);
    assert.equal((p.caFt as number) - (p.saFt as number), 4000);
  }
  assert.ok((g.points[5].aaEffectiveFt as number) > 8000);
  assert.ok(g.yMaxFt > g.yMinFt);
  assert.ok(yTicks(g.yMinFt, g.yMaxFt).length >= 3);
  assert.equal(nearestIndex(0, 6), 0);
  assert.equal(nearestIndex(1, 6), 5);
  assert.equal(nearestIndex(0.5, 6), 3);
});

test('graph: prior trips overlay series + Leadville seed visible', () => {
  assert.deepEqual(PRIOR_TRIPS.map(t => t.id),
    ['denali', 'peru', 'mexico-orizaba', 'ca14ers', 'africa']);
  const denali = priorTripAaSeries(PRIOR_TRIPS[0].days);
  assert.equal(denali.length, 24); // smart-trimmed tail 5000x3 -> 1
  assert.ok(denali.every(p => Number.isFinite(p.aaEffectiveFt)));
  assert.ok(Math.max(...denali.map(p => p.aaEffectiveFt)) > 10000);
  assert.equal(SEED_ACTUAL_DAYS.length, 15);
  assert.equal(SEED_ACTUAL_DAYS[11].sleepFt, 10152);
  assert.equal(SEED_SPO2.length, 12);
  assert.ok(SEED_SPO2.some(r => r.spo2 === 93 && r.pi === 5.3));
});

test('graph emphasis: SA/CA hero thick, AA last thin/faded but default-on', () => {
  assert.deepEqual(SERIES_EMPHASIS.map(s => s.key),
    ['sa', 'ca', 'actualSleep', 'actualMax', 'plannedSleep', 'plannedMax', 'aa']);
  const [sa, ca] = SERIES_EMPHASIS;
  const aa = SERIES_EMPHASIS[SERIES_EMPHASIS.length - 1];
  assert.ok(sa.defaultOn && ca.defaultOn && aa.defaultOn); // Mark Dec 15 01:56
  assert.ok(sa.width > aa.width * 2 && ca.width > aa.width * 2);
  assert.ok(aa.opacity < 0.6);
  assert.match(sa.label, /can sleep at/);
  assert.match(ca.label, /can climb to/);
});

test('SF->now seed: values, labels, idempotent apply, SA/CA from baseline', () => {
  const by = Object.fromEntries(SEED_ACTUAL_DAYS.map(d => [d.date, d]));
  for (let i = 1; i <= 10; i++) {
    const d = by[`2026-12-${String(i).padStart(2, '0')}`];
    assert.deepEqual([d.sleepFt, d.maxFt, d.source], [50, 50, 'seed-assumed']);
  }
  assert.deepEqual([by['2026-12-11'].sleepFt, by['2026-12-11'].maxFt], [5280, 5280]);
  assert.deepEqual([by['2026-12-12'].sleepFt, by['2026-12-12'].maxFt], [10152, 11318]);
  assert.deepEqual([by['2026-12-13'].maxFt, by['2026-12-13'].source], [10400, 'seed-estimate']);
  assert.deepEqual([by['2026-12-15'].sleepFt, by['2026-12-15'].maxFt], [10152, 10152]);
  assert.equal(seedActualsToApply([]).length, 15);
  const seeded = SEED_ACTUAL_DAYS.map(d => ({ ...d, id: `seed-actual-${d.date}` }));
  assert.deepEqual(seedActualsToApply(seeded), []);
  const manual = [{ id: 'm1', date: '2026-12-13', sleepFt: 10152, maxFt: 10600 }];
  assert.ok(!seedActualsToApply(manual).some(d => d.date === '2026-12-13'));
  const stale = [{ ...seeded[10], sleepFt: 5000, maxFt: 5000 }];
  assert.equal(seedActualsToApply(stale).find(d => d.date === '2026-12-11')?.sleepFt, 5280);
  // Graph past SA/CA run from the Dec 1 home baseline through Leadville.
  const actual = SEED_ACTUAL_DAYS.map((d, i) => normalizeDay({
    id: `sa${i}`, kind: 'actual', exertion: 1, hours: 8, ...d }));
  const g = buildGraphSeries(mergePlannedActual([], actual), '2026-12-15');
  assert.equal(g.points[0].date, '2026-12-01');
  assert.equal(g.points[0].actualSleepFt, 50);
  const last = g.points[g.points.length - 1];
  assert.ok((last.saFt as number) > (g.points[9].saFt as number));
  assert.ok(Math.abs((last.caFt as number) - (last.saFt as number) - 4000) < 1);
});

test('graph day divides: daily divides/ticks, week+today stronger, adaptive labels', () => {
  // Dec 1 2026 (Tue) -> Jan 24 2027, 55 days; Mondays Dec 7/14/21/28, Jan 4/11/18.
  const trip = Array.from({ length: 55 }, (_, i) =>
    new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10));
  const labels = (ds: ReturnType<typeof dayDivides>) =>
    ds.filter(d => d.label).map(d => d.label);
  const wide = dayDivides(trip, { plotWidth: 900, today: '2026-12-15' });
  assert.equal(wide.length, 55);
  assert.ok(wide.every(d => d.minorTick));
  assert.ok(wide.every(d => d.lineIndex === d.index
    && d.tickIndex === d.index && d.boundaryIndex === d.index));
  const byDate = Object.fromEntries(wide.map(d => [d.date, d]));
  assert.equal(byDate['2026-12-07'].kind, 'week');
  assert.equal(byDate['2026-12-15'].kind, 'today');
  assert.equal(byDate['2026-12-16'].kind, 'day');
  assert.equal(wide[0].step, 7);
  assert.deepEqual(labels(wide),
    ['Dec 1', 'Dec 7', 'Dec 14', 'Dec 21', 'Dec 28', 'Jan 4', 'Jan 11', 'Jan 18']);
  const zoom = dayDivides(trip.slice(0, 15), { plotWidth: 720, today: '2026-12-15' });
  assert.equal(zoom[0].step, 1);
  assert.equal(labels(zoom).length, 15);
  assert.equal(zoom[0].label, 'Dec 1');
  assert.equal(zoom[1].label, '2');
  const phone = dayDivides(trip, { plotWidth: 320, today: '2026-12-15' });
  assert.equal(phone[0].step, 14);
  assert.ok(labels(phone).length <= 7);
  assert.deepEqual(dayDivides([]), []);
});

import { LAYERS, normalizeLayers } from '../src/core/graph.ts';
test('graph unification: shared layers, warped vs planned-original, prior SA/CA', () => {
  assert.deepEqual(LAYERS.map(l => l.key),
    ['sa', 'ca', 'sleep', 'highpoint', 'planned', 'aa', 'spo2', 'symptoms', 'watch']);
  const d = normalizeLayers(null);
  assert.ok(d.sa && d.ca && d.sleep && d.highpoint && d.planned && d.spo2 && d.aa);
  assert.equal(normalizeLayers({ ca: false }).ca, false);
  assert.equal(normalizeLayers({ aa: false }).aa, false); // toggle still works
  const planned = [['2026-12-12', 5000, 5000], ['2026-12-13', 5000, 5000],
    ['2026-12-20', 9350, 9350]].map(([date, sleepFt, maxFt], i) =>
    normalizeDay({ id: `wp${i}`, date, sleepFt, maxFt, kind: 'planned' }));
  const actual = [normalizeDay({ id: 'wa1', date: '2026-12-12',
      sleepFt: 10152, maxFt: 11318, kind: 'actual' }),
    normalizeDay({ id: 'wa2', date: '2026-12-13',
      sleepFt: 10152, maxFt: 10400, kind: 'actual' })];
  const g = buildGraphSeries(mergePlannedActual(planned, actual), '2026-12-15');
  const last = g.points[g.points.length - 1];
  // Actuals warped future SA well above original planned SA (faint series).
  assert.ok((last.saFt as number) > (last.plannedSaFt as number) + 500);
  assert.ok(Math.abs((last.caFt as number) - (last.saFt as number) - 4000) < 1);
  assert.ok(Math.abs((last.plannedCaFt as number) - (last.plannedSaFt as number) - 4000) < 1);
  const denali = priorTripAaSeries(PRIOR_TRIPS[0].days);
  assert.ok(denali.every(p => p.saFt > 0 && Math.abs(p.caFt - p.saFt - 4000) < 1));
});

import { buildDayDetail, dayNodes, hitTestNode, nodeKindFor, DERIVED_SERIES } from '../src/core/graph.ts';
test('graph nodes: recorded/planned/assumed, tap detail, derived smooth no nodes', () => {
  const planned = [['2026-12-13', 10152, 14000], ['2026-12-14', 10152, 10152],
    ['2026-12-20', 9350, 15459]].map(([date, sleepFt, maxFt], i) =>
    normalizeDay({ id: `np${i}`, date, sleepFt, maxFt, kind: 'planned', label: 'Leadville' }));
  const actual = [normalizeDay({ id: 'na1', date: '2026-12-13', sleepFt: 10152,
      maxFt: 10400, kind: 'actual', source: 'phone', notes: 'Turquoise Lake' }),
    normalizeDay({ id: 'na2', date: '2026-12-01', sleepFt: 50, maxFt: 50,
      kind: 'actual', source: 'seed-assumed' })];
  const merged = mergePlannedActual(planned, actual);
  const g = buildGraphSeries(merged, '2026-12-15');
  const nodes = dayNodes(g.points);
  const by = (date: string, series: string, primary = true) =>
    nodes.find(n => n.date === date && n.series === series && n.primary === primary);
  assert.equal(by('2026-12-13', 'sleep')?.kind, 'recorded');
  assert.equal(by('2026-12-13', 'highpoint')?.valueFt, 10400);
  assert.equal(by('2026-12-13', 'highpoint', false)?.kind, 'planned');
  assert.equal(by('2026-12-14', 'sleep')?.kind, 'assumed'); // past, plan stands in
  assert.equal(by('2026-12-20', 'sleep')?.kind, 'planned'); // future hollow
  assert.equal(by('2026-12-01', 'sleep')?.kind, 'assumed'); // seed-assumed
  assert.equal(nodeKindFor(merged[1], 'sleep', '2026-12-15'), 'recorded');
  assert.deepEqual([...DERIVED_SERIES], ['sa', 'ca', 'aa']);
  assert.ok(nodes.every(n => n.series === 'sleep' || n.series === 'highpoint'));
  assert.ok(dayNodes(g.points, { sleep: false }).every(n => n.series !== 'sleep'));
  const geom = nodes.map((n, i) => ({ ...n, x: i * 40, y: 100 }));
  assert.equal(hitTestNode(geom, 43, 102)?.index, geom[1].index);
  assert.equal(hitTestNode(geom, 999, 999), null);
  const day = g.points.find(p => p.date === '2026-12-13')!;
  const detail = buildDayDetail(day, {
    entries: [{ timestamp: '2026-12-13T17:23:00', spo2: 86, pi: 3.2, hr: 84,
      contextCategory: 'post-exertion', symptoms: 'cold fingers' }],
    checkins: [{ date: '2026-12-13', context: 'evening', composite: 2.4, note: 'tired' }] });
  assert.match(detail.title, /2026-12-13.*recorded/);
  const text = detail.lines.join('\n');
  assert.match(text, /Sleep: recorded 10,152 ft/);
  assert.match(text, /Highpoint: recorded 10,400 ft · planned 14,000 ft/);
  assert.match(text, /SA can sleep at/);
  assert.match(text, /Source: phone/);
  assert.match(text, /Note: Turquoise Lake/);
  assert.match(text, /SpO₂ 86% · PI 3\.2% · HR 84/);
  assert.match(text, /Feeling evening: composite 2\.4\/5/);
});

import { feelingSeries, FEELING_CATEGORIES } from '../src/core/graph.ts';
test('feeling subplot: stacked normalized 1-5, individual, category toggles', () => {
  const dates = ['2026-12-13', '2026-12-14', '2026-12-20'];
  const checkins = [
    { date: '2026-12-13', context: 'morning', composite: 3,
      answers: { headache: 3, fatigue: 5, sleepQuality: 4 } },
    { date: '2026-12-13', context: 'evening', composite: 2,
      answers: { headache: 1, fatigue: 3, exertion: 4 } },
    { date: '2026-12-20', context: 'midday', composite: 1,
      answers: { headache: 1, fatigue: 1 } },
  ];
  const stacked = feelingSeries(checkins, dates, {});
  assert.equal(stacked.mode, 'stacked');
  assert.equal(stacked.points.length, 3);
  assert.equal(stacked.categories.length, FEELING_CATEGORIES.length);
  assert.equal(stacked.points[0].xIndex, -0.25);
  assert.equal(stacked.points[1].xIndex, 0.25);
  for (const pt of stacked.points) {
    assert.ok(pt.stackTop >= 1 && pt.stackTop <= 5);
    let base = 1;
    for (const band of pt.stack) {
      assert.ok(Math.abs(band.base - base) < 1e-9);
      base = band.top;
    }
    assert.ok(Math.abs(base - pt.stackTop) < 1e-9);
  }
  assert.equal(stacked.points[2].stackTop, 1);
  const indiv = feelingSeries(checkins, dates,
    { mode: 'individual', categories: { fatigue: false } });
  assert.equal(indiv.mode, 'individual');
  assert.ok(indiv.categories.every(c => c.key !== 'fatigue'));
  assert.equal(indiv.points[0].values.headache, 3);
});

import {
  axisLegends, displayPoints, nodeFill, phaseLineStyle, todayAxisIndex,
} from '../src/core/graph.ts';
import {
  buildPlannedDay, isValidDateStr, nextDateStr, normalizeTripTitle, tripTitleError,
  plannedDayConflict,
} from '../src/core/trips.ts';
test('Dec 15 layout: title, builder planned days, chart formatting, display window', () => {
  // Editable trip title persisted via kv; blank resets to seed name.
  assert.equal(normalizeTripTitle('  Andes   2026 ', 'Seed'), 'Andes 2026');
  assert.equal(normalizeTripTitle('   ', 'Seed'), 'Seed');
  assert.equal(normalizeTripTitle(null, 'Seed'), 'Seed');
  // Unique titles, no distinguisher (Mark, Dec 15 02:17).
  assert.match(tripTitleError(' denali ', ['Denali'], 'Andes')!, /already exists.*unique/);
  assert.equal(tripTitleError('Andes', ['Denali', 'Andes'], 'Andes'), null);
  assert.match(tripTitleError('  ', ['Denali'])!, /blank/);
  // Builder: edit/add planned sleep/max with validation.
  assert.ok(isValidDateStr('2026-12-11') && !isValidDateStr('2026-02-30')
    && !isValidDateStr('12/11/2026'));
  assert.equal(nextDateStr('2026-12-31'), '2027-01-01');
  const added = buildPlannedDay(
    { date: '2027-01-25', label: ' Extra ', sleepFt: 8000, maxFt: 12000 },
    null, 'south-america-2026-27');
  assert.ok(added.ok && added.day.kind === 'planned'
    && added.day.id === 'planned-2027-01-25' && added.day.label === 'Extra'
    && added.day.source === 'builder');
  const existing = normalizeDay({ id: 'p1', kind: 'planned',
    date: '2026-12-20', label: 'Quito', sleepFt: 9350, maxFt: 9350,
    source: 'workbook-seed' });
  const edited = buildPlannedDay(
    { date: '2026-12-20', label: 'Quito', sleepFt: 9350, maxFt: 15459 },
    existing);
  assert.ok(edited.ok && edited.day.id === 'p1' && edited.day.maxFt === 15459);
  assert.equal(buildPlannedDay(
    { date: '2026-12-20', sleepFt: 10000, maxFt: 9000 }, existing).ok, false);
  assert.equal(buildPlannedDay(
    { date: '2026-13-01', sleepFt: 1, maxFt: 1 }).ok, false);
  assert.equal(buildPlannedDay(
    { date: '2026-12-20', sleepFt: -5, maxFt: 1 }).ok, false);
  assert.ok(buildPlannedDay(
    { date: '2026-12-20', sleepFt: null, maxFt: null }, existing).ok);
  assert.equal(plannedDayConflict([existing], '2026-12-20')?.id, 'p1');
  assert.equal(plannedDayConflict([existing], '2026-12-20', 'p1'), null);
  assert.equal(plannedDayConflict([existing], '2026-12-21'), null);
  // Chart formatting: planned stroke/no-fill, past heavier, future gray.
  assert.equal(nodeFill('planned'), 'none');
  assert.equal(nodeFill('recorded'), 'filled');
  assert.equal(nodeFill('assumed'), 'half');
  const past = phaseLineStyle('past', 4.5);
  const future = phaseLineStyle('future', 4.5);
  assert.ok(past.width > future.width && past.opacity > future.opacity
    && !past.grayscale && future.grayscale);
  assert.deepEqual(axisLegends('imperial', true),
    { left: 'Altitude (ft)', right: 'SpO₂ % (70–100)' });
  assert.deepEqual(axisLegends('si', false),
    { left: 'Altitude (m)', right: null });
  assert.equal(todayAxisIndex(['2026-12-14', '2026-12-15'], '2026-12-15'), 1);
  assert.equal(todayAxisIndex(['2026-12-14'], '2026-12-15'), -1);
  // Display starts Dec 11; Dec 1-10 baseline still drives computation:
  // Dec 11 SA with baseline differs from a no-baseline run.
  const baseline = Array.from({ length: 10 }, (_, i) => normalizeDay({
    id: `b${i}`, kind: 'actual', date: `2026-12-${String(i + 1).padStart(2, '0')}`,
    sleepFt: 50, maxFt: 50, source: 'seed-assumed' }));
  const tripDays = [['2026-12-11', 5280], ['2026-12-12', 10152],
    ['2026-12-15', 10152]].map(([date, sleepFt], i) => normalizeDay({
    id: `t${i}`, kind: 'actual', date, sleepFt, maxFt: sleepFt }));
  const withBase = buildGraphSeries(
    mergePlannedActual([], [...baseline, ...tripDays]), '2026-12-15');
  const shown = displayPoints(withBase.points, '2026-12-11');
  assert.equal(shown[0].date, '2026-12-11');
  assert.ok(shown.every(p => (p.date as string) >= '2026-12-11'));
  const noBase = buildGraphSeries(
    mergePlannedActual([], tripDays), '2026-12-15');
  assert.notEqual(shown[0].saFt, noBase.points[0].saFt);
  assert.equal(shown[0].index, 10); // original index preserved
});

import { altitudeAxisRange, spo2AxisRange, spo2Series, LAYER_SWATCHES } from '../src/core/graph.ts';
test('stacked panels: altitude min 0, SpO2 70-100 extend, swatches, spo2 series', () => {
  assert.equal(altitudeAxisRange([5280, 22841]).min, 0);
  assert.ok(altitudeAxisRange([-200, 5000]).min < -200);
  assert.deepEqual(spo2AxisRange([81, 97]).ticks, [70, 80, 90, 100]);
  assert.equal(spo2AxisRange([64]).min, 55);
  for (const l of LAYERS) assert.ok(LAYER_SWATCHES[l.key].color);
  assert.deepEqual(LAYER_SWATCHES.planned.dash, [6, 4]);
  const { points, range } = spo2Series([
    { timestamp: '2026-12-13T07:24:00', spo2: 81, pi: 7.4, context: 'morning' },
    { timestamp: '2026-12-14T01:44:00', spo2: 85, pi: 2.1, context: 'evening' },
  ], ['2026-12-13', '2026-12-14']);
  assert.deepEqual(points.map(p => p.shape), ['circle', 'cross']); // PI<3 red X
  assert.equal(points[1].suspect, true);
  assert.equal(range.min, 70);
});

import { spo2PointDetail, watchSeries, watchPointDetail } from '../src/core/graph.ts';
test('overnight HRV/resting HR + spo2 detail, blank until data', () => {
  assert.deepEqual(watchSeries([], [], ['2026-12-15']).points, []);
  const c = normalizeCheckin({ date: '2026-12-15', context: 'morning',
    answers: { headache: 2 }, overnightHrvMs: 42, restingHr: 68 });
  assert.equal(c.overnightHrvMs, 42);
  assert.equal(c.overnightRestingHrBpm, 68);
  const s = watchSeries([c], [], ['2026-12-15']);
  assert.match(watchPointDetail(s.points[0]).lines[0], /HRV 42 ms/);
  const d = spo2PointDetail({ kind: 'spo2', piQuality: 'good',
    index: 0, date: '2026-12-14', xIndex: 0,
    spo2: 91, pi: 5.2, hr: 77, suspect: false, shape: 'diamond',
    contextLabel: 'midday', context: 'awake', timestamp: '2026-12-14T13:41' });
  assert.match(d.lines.join(' '), /pulse HR 77 bpm · PI 5\.2%/);
});

import { smartTrimRange } from '../src/core/graph.ts';
test('smart trim prior trips display, model full series', () => {
  const expect: Record<string, [number, number]> = {
    denali: [26, 24], peru: [50, 41], 'mexico-orizaba': [26, 16],
    ca14ers: [48, 43], africa: [50, 41] };
  for (const t of PRIOR_TRIPS) {
    const trim = smartTrimRange(t.days.map(([sleepFt, maxFt]) =>
      ({ sleepFt, maxFt })));
    assert.equal(t.days.length, expect[t.id][0], t.id);
    assert.equal(trim.end - trim.start, expect[t.id][1], t.id);
    assert.equal(priorTripAaSeries(t.days).length, expect[t.id][1], t.id);
  }
  const lead = smartTrimRange([{ sleepFt: 0, maxFt: 0 },
    { sleepFt: 5000, maxFt: 8000 }, { sleepFt: 0, maxFt: 0 },
    { sleepFt: 9000, maxFt: 9000 }]);
  assert.deepEqual([lead.start, lead.end], [1, 4]); // internal zero stays
});

import { combinedBloodSeries, bloodPointDetail } from '../src/core/graph.ts';
test('combined blood panel: seeded coordinates Dec11-start', () => {
  const dates: string[] = [];
  for (let d = new Date(2026, 11, 11); d <= new Date(2027, 0, 24);
    d.setDate(d.getDate() + 1))
    dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  const c = combinedBloodSeries(SEED_SPO2,
    [{ date: '2026-12-15', context: 'morning', overnightHrvMs: 42,
       overnightRestingHrBpm: 68 }], dates);
  assert.equal(c.spo2Points.length, 9); // Dec9-10 pre-trip excluded
  assert.deepEqual(c.spo2Points.map(p => [p.date, p.spo2, p.hr]),
    [['2026-12-12', 95, 70], ['2026-12-12', 90, 80],
     ['2026-12-13', 93, 63], ['2026-12-13', 86, 84],
     ['2026-12-13', 85, 77], ['2026-12-14', 85, 71],
     ['2026-12-14', 81, 69], ['2026-12-14', 90, 72],
     ['2026-12-14', 91, 77]]);
  assert.equal(c.spo2Points[0].xIndex, 1);
  assert.deepEqual(c.spo2Points.filter(p => p.suspect).map(p => p.pi), [2.1]);
  assert.equal(c.spo2Points.find(p => p.suspect)?.shape, 'cross');
  assert.ok(c.hrRange.min <= 63 && c.hrRange.max >= 84);
  assert.match(bloodPointDetail({ ...c.watchPoints[0], kind: 'hrv' }).lines[0],
    /HRV 42 ms/);
});
