import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('Log: Recent check-ins and Entries are collapsible details', () => {
  assert.match(html, /<details class="collapsible" open><summary>Recent check-ins<\/summary><ul id="checkins"><\/ul><\/details>/);
  assert.match(html, /<details class="collapsible" open><summary>Entries<\/summary><ul id="entries"><\/ul><\/details>/);
  assert.ok(!html.includes('<h3>Recent check-ins</h3>'));
  assert.ok(!html.includes('<h2>Entries</h2>'));
  // Feeling check-in and Recent check-ins both belong on Log.
  assert.match(html, /id="checkin-card" data-tab-panel="log" hidden/);
  // Static HTML keeps the form on Log; app.js relocates it to the
  // bottom of Current Trip as Edit Feeling Check-in (see
  // feeling-pinned-edit.test.js).
  const log = html.slice(html.indexOf('data-tab-panel="log"'), html.indexOf('</main>'));
  assert.ok(log.indexOf('<summary>Log entry</summary>') < log.indexOf('id="checkin-card"'));
  assert.ok(log.indexOf('id="checkin-card"') < log.indexOf('<summary>Recent check-ins</summary>'));
  assert.ok(log.indexOf('<summary>Recent check-ins</summary>') < log.indexOf('<summary>Entries</summary>'));
  // Editing a recent check-in routes to the Log form.
  const editHandler = app.slice(app.indexOf("querySelectorAll('[data-ci-edit]')"),
    app.indexOf("wireTitleEdit('current'"));
  assert.match(editHandler, /setTab\('log'\)/);
  // Export/import controls live in Settings Data, outside Entries.
  const entries = html.slice(html.indexOf('<summary>Entries</summary>'));
  assert.ok(!entries.includes('id="export-json"'));
  assert.ok(html.indexOf('id="export-json"') < html.indexOf('<summary>Entries</summary>'));
  assert.match(css, /\.collapsible summary\{[^}]*cursor:pointer/);
  assert.match(css, /\.collapsible\[open\] summary::before\{transform:rotate\(90deg\)\}/);
});

test('Log entry is a collapsible section-fold like the rest', () => {
  assert.match(html, /id="log-entry-card" data-tab-panel="log" hidden><details class="section-fold" id="log-entry-fold" open><summary>Log entry<\/summary><form id="entry-form">/);
  assert.match(html, /<button type="submit">Save entry<\/button><\/form><\/details><\/section>/);
  assert.ok(!html.includes('<h2>Log entry</h2>'));
  // Closed fold must visibly hide the form (Mark Dec 17: v109 Log entry
  // did not collapse on his screen) — explicit CSS, not UA rules alone.
  assert.match(css, /\.section-fold:not\(\[open\]\)>\*:not\(summary\)\{display:none!important\}/);
  assert.match(css, /\.section-fold>summary\{[^}]*cursor:pointer/);
  assert.match(css, /\.section-fold\[open\]>summary::before\{transform:rotate\(90deg\)\}/);
});

test('single-line fields sharing a row bottom-align', () => {
  // Wrapping labels of different lengths must not stagger inputs:
  // grid rows align their cells to the row bottom.
  assert.match(css, /\.grid\{[^}]*align-items:end\}/);
  assert.match(css, /\.spo2-edit-row\{[^}]*align-items:end\}/);
  assert.match(css, /\.builder-row\{[^}]*align-items:end\}/);
  assert.match(sw, /altitude-app-v110/);
});
