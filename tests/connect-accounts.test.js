import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const spec = readFileSync(new URL('../CONNECT-ACCOUNTS.md', import.meta.url), 'utf8');
test('connect accounts: disabled, honest, no secret fields', () => {
  assert.match(html, /id="connect-accounts"/);
  assert.match(html, /Connect Garmin \(needs backend\)/);
  assert.match(html, /Connect Strava \(needs backend\)/);
  assert.equal((html.match(/disabled aria-disabled="true"/g) || []).length >= 2, true);
  assert.doesNotMatch(html, /type="password"|api[- ]?key.*<input|client secret.*<input/i);
  assert.match(html, /Not connected/);
  assert.match(spec, /static PWA/);
  assert.match(spec, /refresh token/);
});
