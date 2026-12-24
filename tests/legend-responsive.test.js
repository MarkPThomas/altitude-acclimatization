import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('small-screen legends: one entry per line, wrap only within an entry', () => {
  const media = css.slice(css.indexOf('Legends on small screens'));
  assert.match(media, /@media\(max-width:640px\)/);
  // Viewer points row stacks like derived: sleep and highpoint each own line.
  assert.match(media, /\.viewer-legend-row\{flex-direction:column;align-items:flex-start;flex-wrap:nowrap\}/);
  // Feeling categories single column (not 2/3 across).
  assert.match(media, /#feeling-categories\{grid-template-columns:minmax\(0,1fr\)\}/);
  // Entries bounded to the line; long text wraps inside its own entry.
  assert.match(media, /\.panel-legend label,\.viewer-legend label,#feeling-categories label\{max-width:100%;min-width:0\}/);
  assert.match(media, /overflow-wrap:break-word/);
  // Panel legends already one entry per row at every width.
  assert.match(css, /\.panel-legend \.legend-grid\{display:grid;gap:2px\}/);
  assert.match(sw, /altitude-app-v124/);
});
