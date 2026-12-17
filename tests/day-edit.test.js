import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayEditGraphValues, changedGraphGroups, applyDayEditGraph }
  from '../day-edit.js';
import { seedGarminToApply } from '../seed-garmin.js';

const entries = [
  { id: 'e-m', timestamp: '2026-12-14T07:24:00', contextCategory: 'morning', spo2: 81, hr: 69, pi: 7.4 },
  { id: 'e-mid-early', timestamp: '2026-12-14T11:51:00', contextCategory: 'awake', spo2: 90, hr: 72, pi: 2.1 },
  { id: 'e-mid', timestamp: '2026-12-14T13:41:00', contextCategory: 'awake', spo2: 91, hr: 77, pi: 5.2 },
  { id: 'e-eve', timestamp: null, datetimeLabel: '2026-12-14 evening', contextCategory: 'evening', spo2: 85, hr: 71, pi: 7.3 },
];
const checkins = [{ id: 'seed-garmin-2026-12-14', date: '2026-12-14',
  context: 'morning', answers: {}, overnightHrvMs: 31,
  overnightRestingHrBpm: 61, garminSource: 'garmin-api', garminStress: 51 }];

test('day-edit values: morning/midday(latest)/evening SpO2+HR+PI, HRV, RHR', () => {
  const v = dayEditGraphValues({ date: '2026-12-14', entries, checkins });
  assert.deepEqual(v, { spo2Morning: 81, hrMorning: 69, piMorning: 7.4,
    spo2Midday: 91, hrMidday: 77, piMidday: 5.2,
    spo2Evening: 85, hrEvening: 71, piEvening: 7.3,
    hrvMs: 31, restingHrBpm: 61 });
  const empty = dayEditGraphValues({ date: '2027-01-01', entries, checkins });
  assert.ok(Object.values(empty).every(x => x === ''));
});

test('unchanged groups never apply; altitude-only save touches nothing', () => {
  const v = dayEditGraphValues({ date: '2026-12-14', entries, checkins });
  assert.deepEqual(changedGraphGroups(v, v), []);
  const out = applyDayEditGraph({ date: '2026-12-14', values: v, snapshot: v, entries, checkins });
  assert.deepEqual(out, { entriesToPut: [], entriesToRemove: [], checkinsToPut: [] });
});

test('manual correction overrides synced entry/checkin in place, provenance manual', () => {
  const snap = dayEditGraphValues({ date: '2026-12-14', entries, checkins });
  const values = { ...snap, spo2Morning: '83', hrvMs: '35' };
  const out = applyDayEditGraph({ date: '2026-12-14', values, snapshot: snap, entries, checkins });
  assert.equal(out.entriesToPut.length, 1);
  assert.equal(out.entriesToPut[0].id, 'e-m');
  assert.equal(out.entriesToPut[0].spo2, 83);
  assert.equal(out.entriesToPut[0].source, 'manual');
  assert.equal(out.checkinsToPut.length, 1);
  assert.equal(out.checkinsToPut[0].overnightHrvMs, 35);
  assert.equal(out.checkinsToPut[0].overnightRestingHrBpm, 61);
  assert.equal(out.checkinsToPut[0].garminStress, 51); // synced extras kept
  assert.equal(out.checkinsToPut[0].garminSource, 'manual');
  // Seed must not revert the manual correction on reload.
  assert.equal(seedGarminToApply(out.checkinsToPut).find(c => c.date === '2026-12-14'), undefined);
});

test('fresh transcription creates manual records; clearing removes/nulls', () => {
  const out = applyDayEditGraph({ date: '2027-01-02',
    values: { spo2Evening: '88', hrEvening: '90', piEvening: '4', hrvMs: '28', restingHrBpm: '70' },
    snapshot: {}, entries, checkins, tripId: 't1' });
  assert.equal(out.entriesToPut[0].id, 'manual-day-2027-01-02-evening');
  assert.equal(out.entriesToPut[0].source, 'manual');
  assert.equal(out.checkinsToPut[0].garminSource, 'manual');
  const snap = dayEditGraphValues({ date: '2026-12-14', entries, checkins });
  const cleared = applyDayEditGraph({ date: '2026-12-14',
    values: { ...snap, spo2Midday: '', hrMidday: '', piMidday: '', hrvMs: '', restingHrBpm: '' },
    snapshot: snap, entries, checkins });
  assert.deepEqual(cleared.entriesToRemove, ['e-mid']);
  assert.equal(cleared.checkinsToPut[0].overnightHrvMs, null);
  assert.equal(seedGarminToApply(cleared.checkinsToPut).find(c => c.date === '2026-12-14'), undefined);
});

test('form fields + pin fills / unpin empties wiring present', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const f of ['spo2Morning','hrMorning','piMorning','spo2Midday','hrMidday',
    'piMidday','spo2Evening','hrEvening','piEvening','hrvMs','restingHrBpm'])
    assert.match(html, new RegExp(`name="${f}"`), f);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /fillDayForm\(idx\)/);
  assert.match(app, /function unpin\(\) \{[^}]*clearDayForm\(\)/);
  assert.match(app, /applyDayEditGraph\(\{ date: f\.date/);
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /altitude-app-v104/);
  assert.match(sw, /day-edit\.js/);
});

test('SpO2 edit rows identical fields/order/widths, vertically aligned', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const rows = [...html.matchAll(/<div class="spo2-edit-row">([\s\S]*?)<\/div><\/div>/g)]
    .map(m => [...m[1].matchAll(/<label>([^<]+)<\/label><input([^>]+)>/g)]
      .map(x => [x[1].replace(/morning|midday|evening/, 'CTX'),
        x[2].replace(/(Morning|Midday|Evening)/, 'CTX')]));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], rows[0]);
  assert.deepEqual(rows[2], rows[0]);
  assert.deepEqual(rows[0].map(r => r[0]), ['SpO2 CTX %', 'HR CTX bpm', 'PI CTX %']);
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.spo2-edit-rows\{grid-column:1\/-1;/);
  assert.match(css, /\.spo2-edit-row\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\);/);
});
