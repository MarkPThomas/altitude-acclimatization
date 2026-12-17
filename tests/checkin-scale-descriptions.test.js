import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('check-in scale descriptions sit beneath their own buttons, no collapsible', () => {
  assert.ok(!html.includes('What the numbers mean'));
  assert.ok(!html.includes('checkin-scales'));
  assert.ok(!app.includes('checkin-scales'));
  assert.ok(!app.includes('row-scale'));
  // Each numbered button and its description share one column wrapper.
  assert.match(app, /class="scale-choice\$\{ciAnswers\[item\.key\] === v \? ' selected' : ''\}"><button[^>]*data-value="\$\{v\}"[\s\S]*?>\$\{v\}<\/button><span class="scale-desc">\$\{esc\(item\.scale\[v - 1\]\)\}<\/span><\/div>/);
  // Five equal columns bound each description to its button's width.
  assert.match(css, /\.scale-btns\{display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(css, /\.scale-choice\{display:flex;flex-direction:column;min-width:0\}/);
  assert.match(css, /\.scale-btns button\{width:100%/);
  assert.match(css, /\.scale-desc\{[^}]*text-align:center;overflow-wrap:anywhere\}/);
  assert.match(sw, /altitude-app-v115/);
});
