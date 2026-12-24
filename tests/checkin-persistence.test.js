import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeCheckin, findCheckinFor, checkinFillState, dueCheckins,
         mergeSyncedWatchFields } from '../checkins.js';
import { parseGarminDailyJson } from '../connect.js';
import { seedGarminMerges } from '../seed-garmin.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('saved morning is found on revisit and marked filled; synced-only is not', () => {
  const saved = normalizeCheckin({ date: '2026-12-17', context: 'morning',
    answers: { headache: 2, mood: 1 } });
  const syncedOnly = normalizeCheckin({ date: '2026-12-17', context: 'midday',
    answers: {}, overnightHrvMs: 40, garminSource: 'garmin-api' });
  const rows = [syncedOnly, saved];
  assert.equal(findCheckinFor(rows, '2026-12-17', 'morning').answers.mood, 1);
  const fill = checkinFillState(rows, '2026-12-17');
  assert.deepEqual(fill.morning, { answered: 2, total: 8, filled: true, complete: false });
  assert.equal(fill.midday.filled, false); // Garmin row alone != feeling check-in
  assert.equal(fill.evening.filled, false);
  // Due logic agrees: synced-only morning does not count as done.
  const due = dueCheckins({ now: new Date(2026, 11, 17, 13, 5),
    checkins: [normalizeCheckin({ date: '2026-12-17', context: 'morning',
      answers: {}, overnightHrvMs: 40 })] });
  assert.equal(due.find(r => r.context === 'morning').status, 'missed');
});

test('synced fields pre-fill/merge; manual differs -> conflict, manual governs', () => {
  const manual = normalizeCheckin({ date: '2026-12-17', context: 'morning',
    answers: { mood: 2 }, overnightHrvMs: 35, watchManual: true,
    garminSource: 'manual', fieldSources: { overnightHrvMs: 'manual' } });
  const m = mergeSyncedWatchFields(manual,
    { date: '2026-12-17', overnightHrvMs: 42, overnightRestingHrBpm: 54,
      garminBodyBattery: 48 }, { source: 'garmin-api' });
  assert.equal(m.record.overnightHrvMs, 35); // manual governs
  assert.equal(m.record.overnightRestingHrBpm, 54); // pre-filled
  assert.equal(m.record.garminBodyBattery, 48);
  assert.equal(m.record.answers.mood, 2); // mood manual-only, untouched
  assert.deepEqual(m.conflicts.map(c => [c.field, c.manual, c.synced]),
    [['overnightHrvMs', 35, 42]]);
  // Choosing synced in the dialogue applies it and re-sources the field.
  const resolved = mergeSyncedWatchFields(m.record,
    { overnightHrvMs: 42 }, { source: 'garmin-api', choices: { overnightHrvMs: 'synced' } });
  assert.equal(resolved.record.overnightHrvMs, 42);
  assert.equal(resolved.record.fieldSources.overnightHrvMs, 'garmin-api');
  assert.equal(resolved.conflicts.length, 0);
  // Later sync updates a synced (non-manual) field without a conflict.
  const again = mergeSyncedWatchFields(resolved.record, { overnightHrvMs: 44 });
  assert.equal(again.record.overnightHrvMs, 44);
  assert.equal(again.conflicts.length, 0);
});

test('Garmin JSON import parses aliases; seed merge reports manual conflicts', () => {
  const parsed = parseGarminDailyJson(JSON.stringify({ days: [
    { date: '2026-12-17', hrv: '42', restingHeartRate: 54, bodyBattery: 48 },
    { date: 'bad', hrv: 1 }] }));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.rows, [{ date: '2026-12-17', context: 'morning',
    answers: {}, overnightHrvMs: 42, overnightRestingHrBpm: 54, garminBodyBattery: 48 }]);
  const manual = normalizeCheckin({ date: '2026-12-14', context: 'morning',
    answers: { headache: 3 }, overnightHrvMs: 99, watchManual: true,
    garminSource: 'manual' });
  const { records, conflicts } = seedGarminMerges([manual]);
  assert.ok(conflicts.some(c => c.date === '2026-12-14' && c.field === 'overnightHrvMs'
    && c.manual === 99 && c.synced === 31));
  const dec14 = records.find(r => r.date === '2026-12-14');
  assert.equal(dec14.overnightHrvMs, 99);
  assert.equal(dec14.answers.headache, 3);
});

test('UI wiring: load on switch, filled marker, upsert, conflict dialogue, SW v80', () => {
  assert.match(app, /function loadCheckinForm/);
  assert.match(app, /switchCheckin\(\$\('#checkin-date'\)\.value/);
  assert.match(app, /✓ \$\{f\.answered\}\/\$\{f\.total\}/);
  assert.match(app, /findCheckinFor\(checkins, date, ciContext\)/); // save upserts
  assert.match(app, /loadCheckinForm\(date, ciContext\); \/\/ stay/);
  assert.doesNotMatch(app, /ciContext = b\.dataset\.due; ciAnswers = \{\}/);
  assert.match(html, /id="sync-conflicts"/);
  assert.match(app, /showSyncConflicts\(conflicts\)/);
  assert.match(app, /mergeSyncedWatchFields\(cur, row/);
  assert.match(sw, /altitude-app-v124/);
});
