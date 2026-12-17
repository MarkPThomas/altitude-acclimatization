import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('Settings tab holds connectivity, altimeter/barometer, and data', () => {
  assert.match(html, /data-tab="settings"[^>]*>Settings<\/button>/);
  assert.match(html, /id="connect-accounts" data-tab-panel="settings" hidden/);
  assert.match(html, /data-tab-panel="settings" hidden><h2>Phone altimeter<\/h2>/);
  assert.match(html, /id="baro-alt"/);
  const data = html.indexOf('<h2>Data</h2>');
  assert.ok(html.lastIndexOf('data-tab-panel="settings"', data) > -1);
  for (const id of ['export-json', 'export-csv', 'export-checkins-csv', 'import'])
    assert.ok(html.indexOf(`id="${id}"`) > data, id + ' in Settings Data');
  assert.ok(html.includes('Exports include all saved data, not only what is displayed.'));
  assert.match(app, /'current', 'viewer', 'builder', 'log', 'settings'/);
  assert.match(html, /\['current','viewer','builder','log','settings'\]/);
});

test('Current Trip order: graphs then editable fields; check-in on Log; each folds', () => {
  const graphs = html.indexOf('id="graphs-fold"');
  const edit = html.indexOf('id="edit-day-fold"');
  const checkin = html.indexOf('id="checkin-fold"');
  assert.ok(graphs > -1 && graphs < edit && edit < html.indexOf('data-tab-panel="viewer"'));
  assert.ok(checkin > html.indexOf('<summary>Log entry</summary>'));
  assert.match(html, /id="checkin-card" data-tab-panel="log" hidden/);
  for (const [id, title] of [['graphs-fold','Graphs'],['edit-day-fold','Edit day'],
      ['checkin-fold','Feeling check-in']])
    assert.match(html, new RegExp(`<details class="section-fold" id="${id}" open><summary>${title}</summary>`));
  assert.match(css, /\.section-fold\[open\]>summary::before\{transform:rotate\(90deg\)\}/);
  assert.match(app, /querySelectorAll\('\.graph-section, #graphs-fold'\)/);
});

test('sw version bumped', () => assert.ok(sw.includes('altitude-app-v109')));
