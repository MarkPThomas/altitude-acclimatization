import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { smartTrimRange, displayWindow } from '../chart.js';

const mk = rows => rows.map(([sleepFt, maxFt], i) => ({
  date: `2024-01-${String(i + 1).padStart(2, '0')}`,
  planned: true, plannedSleepFt: sleepFt, plannedMaxFt: maxFt,
  instanceSleepFt: sleepFt, instanceMaxFt: maxFt }));

test('constant tail keeps at most 3 points (return to base shown)', () => {
  const days = mk([[5000, 9000], [12000, 14000],
    [5348, 5348], [5348, 5348], [5348, 5348], [5348, 5348],
    [5348, 5348], [5348, 5348]]);
  const trim = smartTrimRange(days, { trailingOnly: true });
  assert.deepEqual([trim.start, trim.end, trim.trimmedTrailing], [0, 5, 3]);
  // Exactly 3 constant points: nothing trimmed.
  assert.equal(smartTrimRange(days.slice(0, 5),
    { trailingOnly: true }).trimmedTrailing, 0);
  // Constant sleep!=max tail also caps at 3.
  const flat = mk([[5000, 9000], [1870, 8465], [1870, 8465],
    [1870, 8465], [1870, 8465], [1870, 8465]]);
  assert.equal(smartTrimRange(flat, { trailingOnly: true }).end, 4);
});

test('empty tail drops; low base point (home 50/50) stays', () => {
  const days = mk([[5000, 9000], [8000, 8000], [50, 50], [0, 0],
    [null, null]]);
  const trim = smartTrimRange(days, { trailingOnly: true });
  assert.deepEqual([trim.end, trim.trimmedTrailing], [3, 2]);
});

test('viewer displayWindow trims tail; current trip window does not', () => {
  const merged = mk([[5000, 9000], [12000, 14000],
    [5348, 5348], [5348, 5348], [5348, 5348], [5348, 5348],
    [5348, 5348]]);
  assert.equal(displayWindow(merged, { trimTail: true }).merged.length, 5);
  assert.equal(displayWindow(merged).merged.length, 7);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('trimTail: true')); // viewer only
});

test('no "(completed)" in trip titles; date is sufficient', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("k === 'planned' || k === 'current'"));
  assert.ok(!app.includes('(${normalizeTripKind(t.kind)})'));
});

test('sw version bumped', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /altitude-app-v118/);
});
