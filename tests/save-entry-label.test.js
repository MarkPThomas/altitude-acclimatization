import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('save entry button has no on-device qualifier', () => {
  assert.ok(html.includes('>Save entry</button>'));
  assert.ok(!html.includes('Save entry (on-device)'));
});

test('activity file dialog opens from its button only', () => {
  assert.ok(html.includes('data-file-for="activity-import"'));
  assert.ok(/<input type="file" id="activity-import"[^>]*hidden>/.test(html));
  assert.ok(!/<label>[^<]*<input type="file" id="activity-import"/.test(html));
  assert.ok(app.includes("querySelectorAll('[data-file-for]')"));
});

test('sw version bumped', () => assert.ok(sw.includes('altitude-app-v118')));
