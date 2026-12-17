import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('Save day label has no on-device qualifier', () => {
  assert.ok(html.includes('>Save day</button>'));
  assert.ok(!html.includes('Save day (on-device)'));
});

test('graph title arrow wraps whole section, Legend is indented child', () => {
  const panels = [['altitude','1 - Altitudes','trip-chart'],
    ['spo2-hrv','2 - SpO2 + HRV','spo2-chart'],
    ['strain','3 - Resting-HR strain','strain-chart'],
    ['feeling','4 - Feeling','feeling-chart']];
  for (const [key, title, canvas] of panels) {
    const start = html.indexOf(`data-graph-section="${key}"`);
    const titlePos = html.indexOf(`<summary>${title}</summary>`, start);
    const legendPos = html.indexOf(`data-panel-legend="${key}"`, start);
    const legendSummary = html.indexOf('<summary>Legend</summary>', legendPos);
    const canvasPos = html.indexOf(`id="${canvas}"`, start);
    assert.ok(start > -1 && titlePos > start && legendPos > titlePos &&
      legendSummary > legendPos && canvasPos > legendSummary, key);
    // canvas sits inside the graph-section: its closing </details>
    // comes after the canvas (next section starts later or stack ends)
    const close = html.indexOf('</details>', canvasPos);
    assert.ok(close > canvasPos, key);
  }
  assert.equal((html.match(/<summary>Legend<\/summary>/g) || []).length, 4);
  assert.match(css, /\.graph-section\[open\]>summary::before\{transform:rotate\(90deg\)\}/);
  assert.match(css, /\.panel-legend\{margin:0 0 2px 22px\}/); // indented child
  assert.match(app, /querySelectorAll\('\.graph-section, #graphs-fold'\)/);
  assert.match(app, /addEventListener\('toggle'/);
});

test('sw version bumped', () => assert.ok(sw.includes('altitude-app-v110')));
