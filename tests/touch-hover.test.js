import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('touch tap pins, press-and-hold hovers, no scroll conflict', () => {
  assert.match(app, /LONG_PRESS_MS = 350/);
  assert.match(app, /function attachChartPointer/);
  // both Current Trip panels and Trip Viewer use it
  assert.equal((app.match(/attachChartPointer\(canvas, \{ dayAt,\n/g) || []).length, 2);
  // tap: quick touch up -> tapPin; long-press release -> hoverEnd, no pin
  assert.match(app, /if \(t\.longPress\) \{ hoverEnd\(\); return; \}/);
  assert.match(app, /isUp && Date\.now\(\) - t\.at < LONG_PRESS_MS/);
  // movement before hold cancels (scroll/swipe), cancel ends touch
  assert.match(app, /touch\.cancelled = true; clearTimeout\(touch\.timer\)/);
  assert.match(app, /pointercancel[\s\S]*?endTouch\(ev, false\)/);
  // mouse/pen: move hovers; click pins on release, drag scrubs
  // (behavioral coverage in mouse-drag-scrub.test.js)
  assert.match(app, /press\.dragging = true/);
  // vertical scroll wins; no long-press callout/selection
  assert.match(css, /\.chart-wrap canvas\{[^}]*touch-action:pan-y/);
  assert.match(css, /-webkit-touch-callout:none/);
  assert.match(app, /contextmenu.*preventDefault/);
  assert.match(sw, /altitude-app-v116/);
});
