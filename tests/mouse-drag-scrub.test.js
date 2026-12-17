import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

// Execute the real attachChartPointer with a fake canvas so the
// click-vs-drag distinction is tested behaviorally, not by regex.
function harness() {
  const start = app.indexOf('const LONG_PRESS_MS');
  const end = app.indexOf('function attachMergedPanel');
  assert.ok(start > 0 && end > start, 'attachChartPointer found');
  const listeners = {};
  const canvas = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, right: 400, top: 0, bottom: 200 }),
  };
  const calls = { hover: [], tapPin: [], hoverEnd: 0 };
  const ctx = vm.createContext({ setTimeout, clearTimeout, Date, Math });
  vm.runInContext(app.slice(start, end), ctx);
  ctx.attachChartPointer(canvas, {
    dayAt: ev => Math.max(0, Math.min(39, Math.floor(ev.clientX / 10))),
    hover: (idx, ev, drag) => calls.hover.push([idx, !!drag]),
    tapPin: idx => calls.tapPin.push(idx),
    hoverEnd: () => { calls.hoverEnd++; },
  });
  const fire = (type, x, y = 50, extra = {}) =>
    listeners[type]({ pointerType: 'mouse', pointerId: 1, button: 0,
      clientX: x, clientY: y, preventDefault: () => {}, ...extra });
  return { calls, fire };
}

test('mouse click pins, click-drag scrubs without pinning (Mark Dec 17)', () => {
  const { calls, fire } = harness();
  // Plain hover (no button) still hovers, not a drag.
  fire('pointermove', 55);
  assert.deepEqual(calls.hover, [[5, false]]);
  // Click: down + up with sub-slop movement toggles pin once.
  fire('pointerdown', 55); fire('pointermove', 57); fire('pointerup', 57);
  assert.deepEqual(calls.tapPin, [5]);
  // Drag: down, move well past slop across days, release — scrubs
  // with drag=true and never pins/toggles.
  calls.hover.length = 0;
  fire('pointerdown', 55);
  fire('pointermove', 85); fire('pointermove', 125); fire('pointermove', 205);
  fire('pointerup', 205);
  assert.deepEqual(calls.hover, [[8, true], [12, true], [20, true]]);
  assert.deepEqual(calls.tapPin, [5], 'drag release must not pin');
  assert.equal(calls.hoverEnd, 0, 'release inside canvas keeps slice');
  // Drag ending outside the canvas ends hover.
  fire('pointerdown', 55); fire('pointermove', 455); fire('pointerup', 455);
  assert.equal(calls.hoverEnd, 1);
  assert.deepEqual(calls.tapPin, [5]);
});

test('drag scrubs a pinned slice; plain hover stays frozen', () => {
  assert.match(app, /hover: \(idx, ev, drag\) => \{\s*\n\s*\/\/ Pinned slice frozen against plain hover; a drag scrubs it\.\s*\n\s*if \(pinnedDay\['trip-chart'\] != null && !drag\) return;/);
  assert.match(app, /if \(pinnedDay\[canvas\.id\] != null && !drag\) return;/);
  // No pin-on-pointerdown remains for mouse/pen.
  assert.ok(!/pointerType !== 'touch'\) \{\s*const idx = dayAt\(ev\); if \(idx != null\) tapPin/.test(app));
  assert.match(sw, /altitude-app-v115/);
});
