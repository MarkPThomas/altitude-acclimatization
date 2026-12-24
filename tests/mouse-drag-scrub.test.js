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
  const winListeners = {};
  const fakeWindow = { addEventListener: (type, fn) => {
    (winListeners[type] ||= []).push(fn); } };
  const ctx = vm.createContext({ setTimeout, clearTimeout, Date, Math,
    window: fakeWindow });
  vm.runInContext(app.slice(start, end), ctx);
  ctx.attachChartPointer(canvas, {
    dayAt: ev => Math.max(0, Math.min(39, Math.floor(ev.clientX / 10))),
    hover: (idx, ev, drag) => calls.hover.push([idx, !!drag]),
    tapPin: idx => calls.tapPin.push(idx),
    hoverEnd: () => { calls.hoverEnd++; },
  });
  const fire = (type, x, y = 50, extra = {}) =>
    listeners[type]({ pointerType: 'mouse', pointerId: 1, button: 0,
      buttons: type === 'pointermove' ? 0 : 1, target: canvas,
      clientX: x, clientY: y, preventDefault: () => {}, ...extra });
  const fireWindow = (type, x, y = 50, extra = {}) =>
    winListeners[type].forEach(fn => fn({ pointerType: 'mouse',
      pointerId: 1, button: 0, buttons: 1, target: { id: 'overlay' },
      clientX: x, clientY: y, preventDefault: () => {}, ...extra }));
  const fireMouse = (type, x, y = 50, extra = {}) =>
    listeners[type]({ button: 0,
      buttons: type === 'mouseup' ? 0 : 1, target: canvas,
      clientX: x, clientY: y, preventDefault: () => {}, ...extra });
  return { calls, fire, fireWindow, fireMouse };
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
  assert.match(sw, /altitude-app-v124/);
});

test('touch horizontal drag scrubs at once; vertical drag scrolls (Mark Dec 17)', () => {
  const { calls, fire } = harness();
  const touch = { pointerType: 'touch', buttons: 1 };
  // Horizontal drag: scrubs with drag=true, release ends hover, no pin.
  fire('pointerdown', 55, 50, touch);
  fire('pointermove', 85, 54, touch);
  fire('pointermove', 155, 58, touch);
  fire('pointerup', 155, 58, touch);
  assert.deepEqual(calls.hover, [[8, true], [15, true]]);
  assert.deepEqual(calls.tapPin, []);
  assert.equal(calls.hoverEnd, 1);
  // Vertical-dominant drag: cancelled for page scroll, no scrub/pin.
  calls.hover.length = 0;
  fire('pointerdown', 55, 50, touch);
  fire('pointermove', 60, 90, touch);
  fire('pointermove', 160, 140, touch);
  fire('pointerup', 160, 140, touch);
  assert.deepEqual(calls.hover, []);
  assert.deepEqual(calls.tapPin, []);
  // Quick tap still pins.
  fire('pointerdown', 55, 50, touch);
  fire('pointerup', 55, 50, touch);
  assert.deepEqual(calls.tapPin, [5]);
});

test('window fallback + adopted press: overlay cannot strand a drag', () => {
  const { calls, fire, fireWindow } = harness();
  // Press on canvas, moves/releases land on an overlay (no capture):
  // window fallback still scrubs and ends the drag without pinning.
  fire('pointerdown', 55);
  fireWindow('pointermove', 125);
  fireWindow('pointermove', 205);
  fireWindow('pointerup', 205);
  assert.deepEqual(calls.hover, [[12, true], [20, true]]);
  assert.deepEqual(calls.tapPin, []);
  // Button already held over canvas with no recorded press (down hit
  // an overlay): adopted as a drag, not plain hover.
  calls.hover.length = 0;
  fire('pointermove', 105, 50, { buttons: 1 });
  fire('pointermove', 185, 50, { buttons: 1 });
  fire('pointerup', 185);
  assert.deepEqual(calls.hover, [[10, true], [18, true]]);
  assert.deepEqual(calls.tapPin, []);
});

test('mouse-event fallback scrubs when pointermove is dead (Mark Dec 17)', async () => {
  const { calls, fire, fireMouse } = harness();
  // Pointerdown recorded, pointermove never arrives; compatibility
  // mousemove (after the 80ms dead-stream guard) scrubs the drag.
  fire('pointerdown', 55);
  await new Promise(r => setTimeout(r, 100));
  fireMouse('mousemove', 125);
  fireMouse('mousemove', 205);
  fireMouse('mouseup', 205); // pointerup dead too: release ends drag
  assert.deepEqual(calls.hover, [[12, true], [20, true]]);
  assert.deepEqual(calls.tapPin, [], 'drag release must not pin');
  // No pointer events at all: pure mouse click pins, drag scrubs.
  await new Promise(r => setTimeout(r, 1000));
  fireMouse('mousedown', 55); fireMouse('mouseup', 55);
  assert.deepEqual(calls.tapPin, [5]);
  calls.hover.length = 0;
  fireMouse('mousedown', 55);
  fireMouse('mousemove', 155);
  fireMouse('mouseup', 155);
  assert.deepEqual(calls.hover, [[15, true]]);
  assert.deepEqual(calls.tapPin, [5], 'mouse drag must not pin');
});

test('healthy pointer stream + mouse events never double-pin', () => {
  const { calls, fire, fireMouse } = harness();
  // Chrome order: pointerdown, mousedown, pointermove, mousemove,
  // pointerup, mouseup — exactly one pin, hover from pointer only.
  fire('pointerdown', 55);
  fireMouse('mousedown', 55);
  fire('pointermove', 57);
  fireMouse('mousemove', 57);
  fire('pointerup', 57);
  fireMouse('mouseup', 57);
  assert.deepEqual(calls.tapPin, [5]);
});
