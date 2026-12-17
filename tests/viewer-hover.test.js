import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../chart.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const dates = Array.from({ length: 10 }, (_, i) =>
  `2027-02-${String(i + 1).padStart(2, '0')}`);
const merged = dates.map((date, i) => ({ date,
  instanceSleepFt: 9000 + i * 100, instanceMaxFt: 11000 + i * 100,
  sleepSource: 'planned', maxSource: 'planned' }));
const model = dates.map((date, i) => ({ date, saFt: 12000 + i * 50,
  caFt: 15000 + i * 50, aaEffectiveFt: 9000 + i * 40 }));

function mockCanvas() {
  const dashes = [], widths = [];
  const ctx = new Proxy({ dashes, widths,
    measureText: t => ({ width: String(t).length * 6 }),
    setLineDash: d => dashes.push([...d]),
    stroke: () => widths.push(ctx.lineWidth),
  }, { get: (o, k) => k in o ? o[k] : () => {},
       set: (o, k, v) => (o[k] = v, true) });
  return { clientWidth: 800, clientHeight: 260, width: 0, height: 0,
    getContext: () => ctx, _ctx: ctx };
}

test('viewer lines full size solid, no future dash/dot (Mark Dec 17)', () => {
  assert.deepEqual(C.VIEWER_LINE_STYLE.sleep.dash, []);
  assert.deepEqual(C.VIEWER_LINE_STYLE.highpoint.dash, []);
  assert.ok(C.VIEWER_LINE_STYLE.sleep.width >= 2.25);
  assert.ok(C.VIEWER_LINE_STYLE.highpoint.width >= 2.5);
  const c = mockCanvas();
  C.drawTripChart(c, merged, model, model, [], [],
    { today: '2026-12-17', solidLines: true, selectedIndex: 3 });
  const dashStr = c._ctx.dashes.map(d => d.join(','));
  for (const banned of ['7,4', '0.1,5', '2,3'])
    assert.ok(!dashStr.includes(banned), `viewer dash ${banned}`);
  // Full-size SA/CA stroke present.
  assert.ok(c._ctx.widths.includes(C.SERIES_STYLE.sa.width));
  // Current-trip (non-solid) still uses future dash/dot.
  const c2 = mockCanvas();
  C.drawTripChart(c2, merged, model, model, [], [], { today: '2027-02-03' });
  const d2 = c2._ctx.dashes.map(d => d.join(','));
  assert.ok(d2.includes('7,4') && d2.includes('0.1,5'));
});

test('viewer hover slice redraws like Current Trip (Mark Dec 17)', () => {
  assert.match(app, /let viewerHoverDay = null/);
  assert.match(app, /solidLines: true, selectedIndex: pinnedDay\['viewer-chart'\] \?\? viewerHoverDay/);
  // pointermove updates hover state AND redraws before tooltip.
  assert.match(app, /if \(idx !== viewerHoverDay\) \{ viewerHoverDay = idx; renderViewer\(\); \}/);
  // pointerleave clears hover slice unless pinned.
  assert.match(app, /viewerHoverDay = null; tooltip\.hidden = true; renderViewer\(\);/);
  // Keyboard Enter pins/unpins, arrows move hover/pin.
  assert.match(app, /\['ArrowLeft', 'ArrowRight', 'Enter'\]\.includes\(ev\.key\)/);
});
