import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('prompts honest-limit paragraph is gone from the public app', () => {
  for (const banned of ['Honest limit', 'periodic-sync', 'guaranteed nudge',
    'Prompts show as a banner', 'cannot reliably wake itself',
    'Enable notifications (while app open)'])
    assert.ok(!html.includes(banned), `index.html must not contain: ${banned}`);
  // Status line starts empty — it only carries an informative error.
  assert.match(html, /<p class="mut" id="notify-status" role="status"><\/p>/);
  assert.match(html, /<button id="notify-permission" class="secondary">Enable notifications<\/button>/);
});

test('notify button reflects real state; blocked/unsupported explain on hover/tap', () => {
  assert.match(app, /function syncNotifyButton\(\)/);
  assert.match(app, /btn\.dataset\.notifyState = state/);
  assert.match(app, /'Notifications on'/);
  assert.match(app, /'Notifications blocked'/);
  assert.match(app, /'Notifications unavailable'/);
  // Hover explanation via title; tap on a disabled-looking button surfaces it.
  assert.match(app, /Blocked in browser settings/);
  assert.match(app, /does not support notifications/);
  assert.match(app, /state === 'denied' \|\| state === 'unsupported'[\s\S]{0,120}notify-status'\)\.textContent = \$\('#notify-permission'\)\.title/);
  // Granted: no status copy, button just shows on.
  assert.match(app, /p === 'denied' \? \$\('#notify-permission'\)\.title : ''/);
  assert.match(css, /button\.is-disabled\{opacity:\.55;cursor:not-allowed\}/);
  assert.match(sw, /altitude-app-v112/);
});
