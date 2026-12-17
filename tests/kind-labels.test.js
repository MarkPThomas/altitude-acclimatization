import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('kind options are bare actual/planned, no parenthetical descriptions', () => {
  assert.match(html, /<select name="kind"><option value="actual">actual<\/option><option value="planned">planned<\/option><\/select>/);
  assert.match(html, /<select id="builder-kind"><option value="planned">planned<\/option><option value="actual">actual<\/option>/);
  assert.doesNotMatch(html, /actual \(|planned \(/);
  assert.match(sw, /altitude-app-v115/);
});
