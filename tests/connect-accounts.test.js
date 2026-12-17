import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stravaAuthorizeUrl, parseOAuthCallback, summarizeGarminJson } from '../connect.js';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const spec = readFileSync(new URL('../CONNECT-ACCOUNTS.md', import.meta.url), 'utf8');
test('connect interface honest, no secret fields', () => {
  assert.match(html, /id="connect-accounts"/);
  assert.match(html, /Authorize on Strava/);
  assert.match(html, /Do not paste your API key into this page/);
  assert.match(html, /id="garmin-connect">Connect Garmin</);
  assert.doesNotMatch(html, /Honest limits/);
  // No dev/process copy in the public app (Mark, Dec 17): no doc filenames,
  // backend-contract talk, or implementation narration in Connect/import UI.
  assert.doesNotMatch(html, /Backend contract/);
  assert.doesNotMatch(html, /CONNECT-ACCOUNTS\.md/);
  assert.doesNotMatch(html, /GARMIN\.md/);
  assert.doesNotMatch(html, /static PWA|OAuth token exchange|fakes a sync|needs backend/);
  assert.doesNotMatch(html, /type="password"/i);
  assert.match(spec, /static PWA/); assert.match(spec, /refresh token/);
});
test('strava authorize url + callback parse', () => {
  const u = stravaAuthorizeUrl('12345', 'https://example.github.io/app/', 'xyz');
  assert.match(u, /client_id=12345/); assert.match(u, /activity%3Aread_all/);
  assert.equal(stravaAuthorizeUrl('abc', 'https://x/'), null);
  assert.equal(parseOAuthCallback('?code=abc&scope=read').code, 'abc');
});
test('garmin json summary', () => {
  assert.equal(summarizeGarminJson('[{"date":"2026-12-16","hrv":40}]').count, 1);
  assert.equal(summarizeGarminJson('nope').ok, false);
});
