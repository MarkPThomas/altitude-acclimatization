import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('check-in form has no redundant explanatory copy', () => {
  assert.doesNotMatch(html, /\(editable\)/);
  assert.doesNotMatch(html, /Tap 1–5 per row/);
  assert.doesNotMatch(html, /partial saves count/);
  assert.doesNotMatch(html, /watch — morning/);
  assert.match(html, /Overnight HRV \(ms\)/);
  assert.match(html, /Overnight resting HR \(bpm\)/);
  assert.doesNotMatch(app, /Altitude from \$\{a\.altitudeSource\}/);
  assert.doesNotMatch(app, /edit if wrong/);
  assert.match(sw, /altitude-app-v105/);
});
