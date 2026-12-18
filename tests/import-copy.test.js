import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const importers = readFileSync(new URL('../importers.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
test('activity import copy is external-facing', () => {
  assert.match(html, /Add an activity from Garmin Connect or your watch \(\.fit, \.gpx, or \.tcx\)\. Its highest altitude becomes that day's high point\./);
  for (const banned of ['unzip first','File import below works now','GARMIN.md','web gear menu','Parses on-device',"sets that date's actual max"]) assert.ok(!html.includes(banned), banned);
  assert.ok(!importers.includes('unzip'));
  assert.match(sw, /altitude-app-v121/);
});
