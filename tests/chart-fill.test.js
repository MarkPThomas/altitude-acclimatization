import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../chart.js';

const dates = Array.from({ length: 10 }, (_, i) =>
  `2027-02-${String(i + 1).padStart(2, '0')}`);
const merged = dates.map((date, i) => ({ date,
  instanceSleepFt: 9000 + i * 100, instanceMaxFt: 11000 + i * 100,
  sleepSource: 'planned', maxSource: 'planned' }));
const model = dates.map((date, i) => ({ date, saFt: 12000 + i * 50,
  caFt: 15000 + i * 50, aaEffectiveFt: 9000 + i * 40 }));

// Mock canvas recording each fill(): its color, alpha, and the x-extent
// of the path being filled, so tests can prove WHERE the fill starts.
function mockCanvas() {
  const fills = [];
  let path = [];
  const ctx = new Proxy({ fills,
    measureText: t => ({ width: String(t).length * 6 }),
    beginPath: () => { path = []; },
    moveTo: (x, y) => path.push([x, y]),
    lineTo: (x, y) => path.push([x, y]),
    fill: () => fills.push({ color: ctx.fillStyle, alpha: ctx.globalAlpha,
      minX: Math.min(...path.map(p => p[0])),
      maxX: Math.max(...path.map(p => p[0])) }),
  }, { get: (o, k) => k in o ? o[k] : () => {},
       set: (o, k, v) => (o[k] = v, true) });
  return { clientWidth: 800, clientHeight: 260, width: 0, height: 0,
    getContext: () => ctx, _ctx: ctx };
}
// Curve fills only: node fills share the colors but run at alpha 1.
const curveFills = c => c._ctx.fills.filter(f => f.alpha <= 0.12
  && (f.color === C.NODE_STYLE.sleep.color
    || f.color === C.NODE_STYLE.highpoint.color));

test('Current Trip fill covers past too, not just after today (Mark Dec 17)', () => {
  const c = mockCanvas();
  // Today is day 6 of 10 — most of the curve is past.
  C.drawTripChart(c, merged, model, model, [], [], { today: '2027-02-06' });
  const fills = curveFills(c);
  assert.equal(fills.length, 2); // sleep + highpoint
  const pad = C.chartPad(800, { t: 30 });
  for (const f of fills) {
    // Fill starts at the first day (plot left edge), not at today.
    assert.ok(Math.abs(f.minX - pad.l) < 1, `fill minX ${f.minX} vs pad.l ${pad.l}`);
    assert.ok(f.alpha > 0 && f.alpha <= 0.12);
  }
  assert.deepEqual(fills.map(f => f.alpha).sort(),
    [C.FUTURE_LINE_STYLE.highpoint.fillAlpha,
     C.FUTURE_LINE_STYLE.sleep.fillAlpha].sort());
});

test('Trip Viewer gets the same fill, lines stay solid (Mark Dec 17)', () => {
  assert.equal(C.VIEWER_LINE_STYLE.sleep.fillAlpha,
    C.FUTURE_LINE_STYLE.sleep.fillAlpha);
  assert.equal(C.VIEWER_LINE_STYLE.highpoint.fillAlpha,
    C.FUTURE_LINE_STYLE.highpoint.fillAlpha);
  assert.deepEqual(C.VIEWER_LINE_STYLE.sleep.dash, []);
  assert.deepEqual(C.VIEWER_LINE_STYLE.highpoint.dash, []);
  const c = mockCanvas();
  C.drawTripChart(c, merged, model, model, [], [],
    { today: '2026-12-17', solidLines: true });
  const fills = curveFills(c);
  assert.equal(fills.length, 2);
  const pad = C.chartPad(800, { t: 30 });
  for (const f of fills)
    assert.ok(Math.abs(f.minX - pad.l) < 1, `viewer fill minX ${f.minX}`);
});
