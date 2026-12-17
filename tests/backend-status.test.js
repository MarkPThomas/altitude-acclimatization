import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const fn = readFileSync(new URL('../supabase/functions/backend-status/index.ts', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
test('backend-status returns booleans only, CORS for Pages client', () => {
  assert.match(fn, /providers/);
  assert.match(fn, /access-control-allow-origin/);
  assert.doesNotMatch(fn, /JSON\.stringify\(.*env\.get/); // never echo secret values
  assert.match(fn, /garmin: false/);
});
test('connect copy brief, no honest-limits paragraph, notice wired', () => {
  assert.doesNotMatch(html, /Honest limits/);
  assert.match(html, /id="backend-notice"[^>]*>Account sync isn't available yet\. Manual entry and file import work offline\.</);
  assert.match(html, /id="garmin-connect"/);
  assert.doesNotMatch(html, /strava-client-id|strava-code|Connect Garmin \(needs backend\)/);
  assert.match(app, /backendUnavailableNotice\(\)/);
  assert.match(app, /probeBackend\(\)/);
});
