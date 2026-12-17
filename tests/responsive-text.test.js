// Responsive text sizing (Mark, Dec 17): fluid root font-size saves phone
// space vs laptop; canvas labels scale with canvas width; form fields keep
// a 16px floor so mobile Safari does not auto-zoom on focus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chartFontSize } from '../chart.js';

const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const chart = fs.readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('fluid root: smaller on phone, full 16px on laptop', () => {
  assert.match(css, /html\{font-size:clamp\(14px,12\.8px \+ \.4vw,16px\)\}/);
  assert.match(css, /body\{margin:0;font:1rem\/1\.45/);
  assert.doesNotMatch(css, /body\{[^}]*font:16px/);
  // clamp math: 390px phone -> 14.36px; 800px+ -> capped 16px
  const at = w => Math.min(16, Math.max(14, 12.8 + 0.004 * w));
  assert.ok(at(390) > 14 && at(390) < 14.5);
  assert.equal(at(800), 16);
  assert.equal(at(1280), 16);
});

test('form fields keep 16px floor (no focus auto-zoom)', () => {
  assert.match(css, /input,select,textarea\{[^}]*font-size:max\(1rem,16px\)/);
});

test('canvas label size scales with canvas width', () => {
  assert.equal(chartFontSize(360), 10);
  assert.equal(chartFontSize(430), 10);
  assert.ok(chartFontSize(535) > 10 && chartFontSize(535) < 11);
  assert.equal(chartFontSize(640), 11);
  assert.equal(chartFontSize(880), 11);
  assert.equal(chartFontSize(undefined), 11);
  // no hardcoded 11px canvas fonts remain; every draw entry sets the size
  assert.doesNotMatch(chart, /ctx\.font = '(bold )?11px/);
  assert.equal((chart.match(/setChartFontSize\(W\);/g) || []).length, 5);
});

test('sw version bumped', () => assert.match(sw, /altitude-app-v109/));
