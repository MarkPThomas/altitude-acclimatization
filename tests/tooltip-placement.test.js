import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tooltipLeft, tooltipTop } from '../chart.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

// Mark, Dec 17: near the right edge the tooltip stayed right-justified
// and obscured the graph/slice; flip to the left of the slice instead.
test('tooltip prefers right of slice when it fits', () => {
  assert.equal(tooltipLeft(100, 200, 800), 114);
  assert.equal(tooltipLeft(582, 200, 800), 596); // exactly fits
});

test('tooltip flips left of slice when right side lacks room', () => {
  const left = tooltipLeft(700, 200, 800);
  assert.equal(left, 700 - 14 - 200);
  assert.ok(left + 200 < 700, 'tooltip ends before the slice');
  // Every anchor in the right zone flips clear of the slice.
  for (let x = 583; x <= 796; x += 7)
    assert.ok(tooltipLeft(x, 200, 800) + 200 <= x - 14, `x=${x}`);
});

test('tooltip stays inside when neither side fits whole', () => {
  for (let x = 0; x <= 360; x += 20) {
    const left = tooltipLeft(x, 320, 360);
    assert.ok(left >= 0 && left + 320 <= 360 - 4 + 0.001, `x=${x}`);
  }
});

test('tooltip flips below cursor when top lacks room', () => {
  assert.equal(tooltipTop(200, 80, 260), 200 - 12 - 80);
  assert.equal(tooltipTop(40, 80, 260), 40 + 14);
});

test('both chart paths anchor to slice and flip (no right-edge clamp)', () => {
  assert.match(app, /tooltipLeft\(anchorX, tooltip\.offsetWidth/);
  assert.equal((app.match(/tooltipLeft\(anchorX/g) || []).length, 2);
  assert.equal((app.match(/tooltipTop\(/g) || []).length, 2);
  assert.doesNotMatch(app,
    /clientX - r\.left \+ 14,\s*\n?\s*r\.width - tooltip\.offsetWidth/);
  assert.match(sw, /altitude-app-v96/);
});
