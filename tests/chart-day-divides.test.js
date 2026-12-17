import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayDivides } from '../chart.js';

// Dec 1 2026 (Tue) → Jan 24 2027: 55 days, Mondays Dec 7/14/21/28, Jan 4/11/18.
const trip = Array.from({ length: 55 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 11, 1 + i));
  return d.toISOString().slice(0, 10);
});
const labels = ds => ds.filter(d => d.label).map(d => d.label);

test('every day gets a divide + minor tick; major = labeled only', () => {
  const ds = dayDivides(trip, { plotWidth: 900, today: '2026-12-15' });
  assert.equal(ds.length, 55);
  assert.ok(ds.every(d => d.minorTick));
  // Line and tick both at day center — exactly aligned (Mark, Dec 15).
  assert.ok(ds.every(d => d.lineIndex === d.index && d.tickIndex === d.index
    && d.boundaryIndex === d.index));
  const byDate = Object.fromEntries(ds.map(d => [d.date, d]));
  assert.equal(byDate['2026-12-07'].kind, 'week'); // Monday
  assert.equal(byDate['2026-12-14'].kind, 'week');
  assert.equal(byDate['2026-12-15'].kind, 'today');
  assert.equal(byDate['2026-12-16'].kind, 'day');
  assert.ok(byDate['2026-12-07'].major); // labeled Monday
  assert.ok(!byDate['2026-12-15'].major && !byDate['2026-12-15'].label); // today: orange line/pill, not major set
});

test('zoomed past+14 on wide preview: daily labels', () => {
  const ds = dayDivides(trip.slice(0, 15), { plotWidth: 720, today: '2026-12-15' });
  assert.equal(ds[0].step, 1);
  assert.equal(labels(ds).length, 15);
  assert.equal(ds[0].label, 'Dec 1');
  assert.equal(ds[1].label, '2'); // day number, month only on 1st/first
  assert.equal(ds[14].label, '15');
});

test('whole trip labels adapt: weekly Mondays wide, fortnightly on phone', () => {
  const wide = dayDivides(trip, { plotWidth: 900, today: '2026-12-15' });
  assert.equal(wide[0].step, 7);
  assert.deepEqual(labels(wide),
    ['Dec 1', 'Dec 7', 'Dec 14', 'Dec 21', 'Dec 28', 'Jan 4', 'Jan 11', 'Jan 18']);
  const phone = dayDivides(trip, { plotWidth: 320, today: '2026-12-15' });
  assert.equal(phone[0].step, 14);
  assert.ok(labels(phone).length <= 7);
  assert.ok(labels(phone).includes('Dec 7'));
  // Mid-range: every 2–3 days.
  const mid = dayDivides(trip.slice(0, 30), { plotWidth: 720 });
  assert.ok([2, 3].includes(mid[0].step));
  assert.ok(labels(mid).length <= 15);
});

test('undated points: Day N labels, week divide every 7', () => {
  const ds = dayDivides(Array(10).fill(null), { plotWidth: 720 });
  assert.equal(ds[0].label, 'Day 1');
  assert.equal(ds[7].kind, 'week');
  assert.deepEqual(dayDivides([]), []);
});

test('major gridline = major tick = label at every step (Mark, Dec 17)', () => {
  // Regression: strong gridlines used to follow Mondays (7d) while major
  // ticks/labels followed the 2-3d label step. Now one set: major <=> label.
  for (const [dates, plotWidth] of [[trip, 900], [trip, 320],
      [trip.slice(0, 30), 720], [trip.slice(0, 15), 720],
      [Array(10).fill(null), 720]]) {
    const ds = dayDivides(dates, { plotWidth, today: '2026-12-15' });
    assert.ok(ds.every(d => d.major === !!d.label),
      `step ${ds[0].step}: major set must equal labeled set`);
    assert.ok(ds.every(d => d.lineIndex === d.tickIndex && d.tickIndex === d.index));
  }
  // Mid-range step 2/3: a Monday between labels is minor, not a stray major.
  const mid = dayDivides(trip.slice(0, 30), { plotWidth: 720 });
  const monday = mid.find(d => d.kind === 'week' && !d.label);
  if (monday) assert.ok(!monday.major);
});
