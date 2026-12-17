import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localToday, daySliderX, indexAtSliderX, smartTrimRange,
  displayWindow, TODAY_LABEL } from '../chart.js';

test('localToday uses local date, not UTC (Dec 15 02:13 MST != 12-16)', () => {
  assert.equal(localToday(new Date(2026, 11, 15, 2, 13)), '2026-12-15');
  assert.equal(localToday(new Date(2026, 11, 15, 23, 59)), '2026-12-15');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('today: localDateStr()'));
  assert.ok(!app.includes("d.value = new Date().toISOString().slice(0, 10)"));
});

test('day slider geometry round-trips across panels', () => {
  for (const i of [0, 1, 10, 44])
    assert.equal(indexAtSliderX(daySliderX(i, 45, 52, 700), 45, 52, 700), i);
  assert.equal(indexAtSliderX(-999, 45, 52, 700), 0);
  assert.equal(indexAtSliderX(99999, 45, 52, 700), 44);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // Contiguous stacked panels in order, slider overlay, no readout block.
  const order = ['id="stacked-panels"', 'id="day-slider-handle"',
    'id="trip-chart"', 'id="spo2-chart"', 'id="strain-chart"', 'id="feeling-chart"'].map(x => html.indexOf(x));
  assert.ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])));
  assert.ok(!html.includes('node-readout'));
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(!app.includes('showReadout'));
  assert.ok(app.includes("handle.addEventListener('pointerdown'"));
});

test('today label sits below horizontal date labels, no overlap', () => {
  assert.ok(TODAY_LABEL.boxY >= TODAY_LABEL.dateLabelBaseline + 4);
  assert.ok(TODAY_LABEL.textBaseline > TODAY_LABEL.dateLabelBaseline);
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  assert.ok(chart.includes('showDateAxis === false ? 16 : 54')); // date axis bottom panel only
});

test('smart trim prior trips: placeholder ends + repeated home tail', () => {
  const seed = JSON.parse(readFileSync(
    new URL('../trips-seed.json', import.meta.url), 'utf8'));
  // Constant tail keeps at most 3 points (Mark, Dec 17).
  const expect = { denali: [26, 26, 0], peru: [50, 43, 7],
    'mexico-orizaba': [26, 18, 8], ca14ers: [48, 43, 5],
    africa: [50, 43, 7] };
  for (const t of seed.trips.filter(t => expect[t.id])) {
    const trim = smartTrimRange(t.plannedDays);
    const [total, shown, trail] = expect[t.id];
    assert.equal(t.plannedDays.length, total, t.id);
    assert.equal(trim.end - trim.start, shown, t.id);
    assert.equal(trim.trimmedTrailing, trail, t.id);
    assert.equal(trim.trimmedLeading, 0, t.id);
  }
  // Leading sea-level placeholders trim; internal zeros stay.
  const trim = smartTrimRange([
    { sleepFt: 0, maxFt: 0 }, { sleepFt: 50, maxFt: 50 },
    { sleepFt: 5000, maxFt: 8000 }, { sleepFt: 0, maxFt: 0 },
    { sleepFt: 9000, maxFt: 9000 }]);
  assert.deepEqual([trim.start, trim.end], [2, 5]);
  // Current trip display not prior-trimmed (Santiago repeat stays).
  const merged = [{ date: '2027-01-19', planned: true,
      plannedSleepFt: 1870, plannedMaxFt: 8465 },
    ...Array.from({ length: 5 }, (_, i) => ({
      date: `2027-01-${20 + i}`, planned: true,
      plannedSleepFt: 1870, plannedMaxFt: 1870 }))];
  assert.equal(displayWindow(merged).merged.length, 6);
  // Constant tail keeps at most 3 points (Mark, Dec 17).
  assert.equal(displayWindow(merged, { prior: true }).merged.length, 4);
});

test('SF final day seed is home 50/50, not cabin 0/8000', () => {
  const seed = JSON.parse(readFileSync(
    new URL('../trips-seed.json', import.meta.url), 'utf8'));
  const sf = seed.trips[0].plannedDays.at(-1);
  assert.equal(sf.date, '2027-01-24');
  assert.deepEqual([sf.sleepFt, sf.maxFt], [50, 50]);
});
