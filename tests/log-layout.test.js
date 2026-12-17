import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('Log: Recent check-ins and Entries are collapsible details', () => {
  assert.match(html, /<details class="collapsible" open><summary>Recent check-ins<\/summary><ul id="checkins"><\/ul><\/details>/);
  assert.match(html, /<details class="collapsible" open><summary>Entries<\/summary><ul id="entries"><\/ul><\/details>/);
  assert.ok(!html.includes('<h3>Recent check-ins</h3>'));
  assert.ok(!html.includes('<h2>Entries</h2>'));
  // Export/import controls live in Settings Data, outside Entries.
  const entries = html.slice(html.indexOf('<summary>Entries</summary>'));
  assert.ok(!entries.includes('id="export-json"'));
  assert.ok(html.indexOf('id="export-json"') < html.indexOf('<summary>Entries</summary>'));
  assert.match(css, /\.collapsible summary\{[^}]*cursor:pointer/);
  assert.match(css, /\.collapsible\[open\] summary::before\{transform:rotate\(90deg\)\}/);
});

test('single-line fields sharing a row bottom-align', () => {
  // Wrapping labels of different lengths must not stagger inputs:
  // grid rows align their cells to the row bottom.
  assert.match(css, /\.grid\{[^}]*align-items:end\}/);
  assert.match(css, /\.spo2-edit-row\{[^}]*align-items:end\}/);
  assert.match(css, /\.builder-row\{[^}]*align-items:end\}/);
  assert.match(sw, /altitude-app-v91/);
});
