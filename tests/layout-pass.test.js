import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tripDisplayName, renameTrip, editDayAltitudes, buildTrip,
  exportBundle, parseBundle, mergePlannedActual, warpedTripModel } from '../trips.js';
import { displayWindow, grayish, axisLegends, PAST_FUTURE_STYLE } from '../chart.js';

test('display name: custom distinguisher, else start date, editable title', () => {
  const t = { id: 't', name: 'SA', kind: 'current-planned', startDate: '2026-12-11' };
  assert.equal(tripDisplayName(t), 'SA (from 2026-12-11)');
  const r = renameTrip(t, { name: 'Andes', distinguisher: 'planned v2' });
  assert.equal(tripDisplayName(r), 'Andes (planned v2)');
  assert.equal(renameTrip(r, { name: '  ' }).name, 'Andes');
});
test('edit altitudes: past actual + future planned, max>=sleep, provenance', () => {
  const d = { id: 'd', tripId: 't', kind: 'actual', date: '2026-12-13',
    sleepFt: 10152, maxFt: 10400, source: 'seed-estimate' };
  const e = editDayAltitudes(d, { maxFt: 10500 });
  assert.equal(e.maxFt, 10500); assert.equal(e.source, 'manual-edit');
  assert.equal(editDayAltitudes(d, { sleepFt: 11000 }).maxFt, 11000);
  assert.equal(editDayAltitudes(d, { sleepFt: null }).sleepFt, null);
});
test('builder: new trip, daily dates, distinguisher default planned', () => {
  const { trip, days } = buildTrip({ name: 'Kili', startDate: '2027-02-01',
    rows: [{ label: 'gate', sleepFt: 6000 }, { label: 'camp', sleepFt: 9000, maxFt: 9500 }] });
  assert.equal(tripDisplayName(trip), 'Kili (planned)');
  assert.deepEqual(days.map(d => d.date), ['2027-02-01', '2027-02-02']);
  assert.equal(days[0].maxFt, null);
  assert.throws(() => buildTrip({ name: '', rows: [{}] }), /name/);
});
test('export/import v4 carries trips, edits, prefs; v3 still parses', () => {
  const b = exportBundle({ trips: [{ id: 't', name: 'X', distinguisher: 'planned' }],
    days: [{ id: 'd', sleepFt: 1 }], prefs: { currentTripId: 't', activeTab: 'viewer' } });
  assert.equal(b.version, 4);
  const back = parseBundle(JSON.stringify(b));
  assert.equal(back.trips[0].distinguisher, 'planned');
  assert.equal(back.prefs.activeTab, 'viewer');
  assert.equal(parseBundle({ app: 'altitude-app', version: 3, entries: [] }).prefs, null);
});
test('display starts trip start Dec 11; Dec 1-10 baseline still warps SA', () => {
  const actual = Array.from({ length: 10 }, (_, i) => ({
    id: 'a' + i, tripId: 't', kind: 'actual',
    date: `2026-12-${String(i + 1).padStart(2, '0')}`,
    sleepFt: 50, maxFt: 50, source: 'seed-assumed' }));
  const planned = [{ id: 'p', tripId: 't', kind: 'planned', date: '2026-12-11',
    sleepFt: 5280, maxFt: 5280 }, { id: 'p2', tripId: 't', kind: 'planned',
    date: '2026-12-12', sleepFt: 10152, maxFt: 11318 }];
  const merged = mergePlannedActual(planned, actual);
  const win = displayWindow(merged);
  assert.equal(win.startIndex, 10);
  assert.equal(win.merged[0].date, '2026-12-11');
  const { warpedModel } = warpedTripModel(merged, '2026-12-15');
  assert.equal(warpedModel.length, 12); // baseline computed, just not shown
  assert.ok(warpedModel.at(-1).saFt > 10050);
});
test('formatting: planned stroke-no-fill, past heavy/future gray, axis legends', () => {
  assert.equal(PAST_FUTURE_STYLE.plannedNodeFill, null);
  assert.ok(PAST_FUTURE_STYLE.pastWidthScale > 1);
  assert.ok(PAST_FUTURE_STYLE.futureWidthScale < 1);
  assert.notEqual(grayish('#1fae6b'), '#1fae6b');
  assert.deepEqual(axisLegends({ units: 'si' }),
    { left: 'Altitude (m)', right: 'SpO2 %' });
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const tab of ['Current Trip', 'Trip Viewer', 'Trip Builder'])
    assert.ok(html.includes(tab), tab);
  assert.ok(!html.includes('show-pretrip'), 'no pre-trip toggle UI');
});
