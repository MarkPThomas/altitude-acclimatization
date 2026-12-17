import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
test('Strava/Garmin titles top-aligned in Connect accounts', () => {
  // Both titles live in the same .grid inside #connect-accounts
  assert.match(html, /id="connect-accounts"[\s\S]*?<div class="grid">[\s\S]*?<h3>(?:<svg[^>]*>[\s\S]*?<\/svg>)?Strava<\/h3>[\s\S]*?<h3>(?:<svg[^>]*>[\s\S]*?<\/svg>)?Garmin<\/h3>/);
  // .grid bottom-aligns form fields; Connect grid must override to start
  // so the shorter Strava column's title is not pushed down to Garmin's height.
  assert.match(css, /\.grid\{[^}]*align-items:end\}/);
  assert.match(css, /#connect-accounts \.grid\{align-items:start;/);
  // Stacks to one column when two comfortable (~260px) columns don't fit,
  // rather than squeezing into the generic 240px-minimum .grid.
  assert.match(css, /#connect-accounts \.grid\{[^}]*grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,260px\),1fr\)\)\}/);
  assert.match(css, /#connect-accounts h3\{margin-top:0\}/);
  assert.match(sw, /altitude-app-v118/);
});
