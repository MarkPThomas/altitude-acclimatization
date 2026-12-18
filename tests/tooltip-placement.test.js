import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tooltipLeft, tooltipTop, tooltipFlag } from '../chart.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

// Mark, Dec 17: near the right edge the tooltip stayed right-justified
// and obscured the graph/slice; flip to the left of the slice instead.
test('tooltip prefers right of slice when it fits, offset clear', () => {
  // 28px gap (was 14): large box sits farther from slice/nodes.
  assert.equal(tooltipLeft(100, 200, 800), 128);
  assert.equal(tooltipLeft(568, 200, 800), 596); // exactly fits
});

test('tooltip flips left of slice when right side lacks room', () => {
  const left = tooltipLeft(700, 200, 800);
  assert.equal(left, 700 - 28 - 200);
  assert.ok(left + 200 < 700, 'tooltip ends before the slice');
  // Every anchor in the right zone flips clear of the slice.
  for (let x = 569; x <= 796; x += 7)
    assert.ok(tooltipLeft(x, 200, 800) + 200 <= x - 28, `x=${x}`);
});

test('tooltip stays inside when neither side fits whole', () => {
  for (let x = 0; x <= 360; x += 20) {
    const left = tooltipLeft(x, 320, 360);
    assert.ok(left >= 0 && left + 320 <= 360 - 4 + 0.001, `x=${x}`);
  }
});

test('tooltip flips below cursor when top lacks room', () => {
  assert.equal(tooltipTop(200, 80, 260), 200 - 20 - 80);
  assert.equal(tooltipTop(40, 80, 260), 40 + 20);
});

test('both chart paths anchor to slice and flip (no right-edge clamp)', () => {
  // Shared placeTooltip: wide = floating flip box, phone = flag.
  assert.match(app, /tooltipLeft\(anchorX, tooltip\.offsetWidth/);
  assert.equal((app.match(/^\s+placeTooltip\(tooltip, canvas, anchorX/gm) || []).length, 2);
  assert.match(app, /r\.width <= 640/);
  assert.match(app, /tooltipFlag\(anchorX, clientY - r\.top/);
  assert.doesNotMatch(app,
    /clientX - r\.left \+ 14,\s*\n?\s*r\.width - tooltip\.offsetWidth/);
  assert.match(sw, /altitude-app-v122/);
});

test('tooltip background translucent, text haloed readable', () => {
  // Graph/slice shows through; no opaque var(--card) fill.
  assert.match(css, /\.node-tooltip\{[^}]*background:color-mix\(in srgb,var\(--card\) 76%,transparent\)/);
  assert.doesNotMatch(css, /\.node-tooltip\{[^}]*background:var\(--card\);/);
  assert.match(css, /\.node-tooltip\{[^}]*text-shadow:0 0 4px var\(--card\)/);
  assert.match(css, /\.node-tooltip\{[^}]*backdrop-filter:blur\(1\.5px\)/);
});

// Mark, Dec 17: on mobile the large tooltip covers most of the graph
// even translucent — compact flag at the panel edge away from the
// finger, flying off the slice pole.
test('mobile flag pins to edge away from finger', () => {
  // Finger lower half -> flag at top edge; upper half -> bottom edge.
  const top = tooltipFlag(100, 300, 220, 100, 390, 358);
  assert.equal(top.side, 'top'); assert.equal(top.top, 6);
  const bot = tooltipFlag(100, 40, 220, 100, 390, 358);
  assert.equal(bot.side, 'bottom'); assert.equal(bot.top, 358 - 100 - 6);
});

test('mobile flag flies away from pole and stays inside panel', () => {
  // Slice left-of-center: flag extends right from the pole.
  const l = tooltipFlag(80, 300, 220, 100, 390, 358);
  assert.equal(l.left, 80); assert.equal(l.poleX, 10); // clamped in
  // Slice right-of-center: flag extends left, ends at the pole.
  const r = tooltipFlag(330, 300, 220, 100, 390, 358);
  assert.equal(r.left + 220, 330); assert.equal(r.poleX, 210);
  // Every slice position: flag inside panel, pole points at slice
  // (within the 10px inset clamp at the extremes).
  for (let x = 20; x <= 370; x += 10) {
    const f = tooltipFlag(x, 300, 220, 100, 390, 358);
    assert.ok(f.left >= 4 && f.left + 220 <= 390 - 4, `x=${x} inside`);
    assert.ok(Math.abs(f.left + f.poleX - x) <= 10, `x=${x} pole`);
    assert.ok(f.top + 100 < 358 / 2, `x=${x} top strip only`);
  }
});

test('mobile flag compact CSS with pole pointer', () => {
  assert.match(css, /\.node-tooltip\.flag\{max-width:min\(250px,68%\);padding:6px 8px;/);
  assert.match(css, /\.node-tooltip\.flag\{[^}]*font-size:\.78rem/);
  assert.match(css, /\.node-tooltip\.flag::after\{[^}]*left:var\(--pole-x,50%\)/);
  assert.match(css, /\[data-side="top"\]::after\{top:100%;border-top-color:#888a/);
  assert.match(css, /\[data-side="bottom"\]::after\{bottom:100%;border-bottom-color:#888a/);
  assert.match(app, /classList\.toggle\('flag', mobile\)/);
  assert.match(app, /setProperty\('--pole-x', f\.poleX/);
});

// Dec 17: hover slice "stopped working" with the flag tooltip — the
// pinned tooltip had pointer-events:auto, so the flag strip at the
// panel edge ate canvas pointer moves (pointerleave + no move events
// while over the tooltip). Tooltip must never block the canvas.
test('tooltip never blocks canvas pointer events, pinned or not', () => {
  assert.match(css, /\.node-tooltip\{[^}]*pointer-events:none/);
  assert.match(css, /\.node-tooltip\.pinned\{pointer-events:none\}/);
  assert.doesNotMatch(css, /\.node-tooltip[^{]*\{[^}]*pointer-events:auto/);
});
