import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs';
import { viewerTrips, selectorTrips, migrateTrips, normalizeTripKind } from '../trips.js';
const seed = JSON.parse(fs.readFileSync(new URL('../trips-seed.json', import.meta.url)));
const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('California 14ers is an unlabeled simulation, not planned', () => {
  const ca = seed.trips.find(t => t.id === 'ca14ers');
  assert.equal(ca.kind, 'simulation');
  assert.equal(ca.name, 'California 14ers');
  assert.equal(normalizeTripKind('simulation'), 'simulation');
  // Existing DBs migrate off planned + scenario labeling, idempotently.
  const legacy = [{ id: 'ca14ers', name: 'Colorado 14ers repeated-weekend scenario',
    kind: 'planned', startDate: null, endDate: null }];
  const m = migrateTrips(legacy, [], null);
  assert.equal(m.trips[0].kind, 'simulation');
  assert.equal(m.trips[0].name, 'California 14ers');
  assert.deepEqual(migrateTrips(m.trips, [], null), { trips: [], days: [] });
  // No selector suffix for simulations; no Start-as-Current for them.
  assert.match(app, /k === 'planned' \|\| k === 'current'/);
  assert.match(app, /viewer-make-current'\)\.hidden = !trip \|\| normalizeTripKind\(trip\.kind\) === 'simulation'/);
});

test('South America planned original deduped once current copy exists', () => {
  const view = viewerTrips(seed.trips, 'south-america-2026-27');
  assert.ok(!view.some(t => t.name.startsWith('South America')));
  const selectable = selectorTrips(seed.trips);
  assert.equal(selectable.filter(t => t.name.startsWith('South America')).length, 1);
  assert.equal(selectable.find(t => t.name.startsWith('South America')).kind, 'current');
  assert.match(app, /const selectable = selectorTrips\(trips\)/);
});

test('sw version bumped', () => assert.match(sw, /altitude-app-v118/));
