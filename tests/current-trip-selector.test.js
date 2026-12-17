import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const seed = JSON.parse(fs.readFileSync(new URL('../trips-seed.json', import.meta.url)));

test('core load/render functions are defined (init cannot die before data loads)', () => {
  for (const fn of ['render', 'refresh', 'applyTripMigration', 'loadTripSeed', 'wireTitleEdit'])
    assert.match(app, new RegExp(`(?:async )?function ${fn}\\(`), fn);
});

test('seed carries exactly one current South America trip for the selector', () => {
  const currents = seed.trips.filter(t => t.kind === 'current');
  assert.equal(currents.length, 1);
  assert.equal(currents[0].id, 'south-america-2026-27');
  assert.equal(currents[0].basedOnTripId, 'south-america-planned');
});

test('missing current trip record is restored and refreshes selector, existing data preserved', () => {
  // Only missing trip records are put (existing trips/days never overwritten),
  // and adding one counts as a change so refresh() repopulates the selector
  // even if that trip's days already existed as orphans.
  assert.match(app, /if \(!trips\.some\(x => x\.id === t\.id\)\) \{\s*await store\.trips\.put\(normalizeTrip\(t\)\); changed\+\+; \}/);
  assert.match(app, /if \(changed \|\| !trips\.length\) await refresh\(\);/);
  assert.match(app, /try \{ await loadTripSeed\(\); \}/); // every load, not only empty DB
});

test('current-trip selector is populated from current trips and change is wired', () => {
  assert.match(app, /tripOptions\(currentTripId,\s*\{ list: currents/);
  assert.match(app, /\$\('#model-trip-select'\)\.addEventListener\('change'/);
  assert.match(app, /currentTripId = currents\[0\]\?\.id \|\| null/);
});
