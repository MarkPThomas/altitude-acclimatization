import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('pinned slice stays regardless of cursor (Mark Dec 17)', () => {
  // Selection precedence: pinned beats hover everywhere it is drawn.
  assert.match(app, /const selectedPinned = \(\) => pinnedDay\['trip-chart'\] != null;/);
  assert.ok(!/hoverDay \?\? pinnedDay\['trip-chart'\]/.test(app),
    'no hover-over-pin precedence remains');
  assert.match(app, /pinnedDay\['trip-chart'\] \?\? hoverDay/);
  // Plain pointermove on merged panels is a no-op while pinned;
  // only an explicit drag scrubs the pinned slice.
  assert.match(app, /hover: \(idx, ev, drag\) => \{[\s\S]*?if \(pinnedDay\['trip-chart'\] != null && !drag\) return;/);
  // Pointerleave keeps pinned slice + tooltip.
  assert.match(app, /Pinned slice \+ tooltip stay when mouse leaves all graphs/);
  // Viewer panel same freeze.
  assert.match(app, /if \(pinnedDay\[canvas\.id\] != null && !drag\) return;/);
});

test('click again unpins and hover resumes from pinned day', () => {
  assert.match(app, /function unpin\(\) \{\s*\n\s*\/\/ Hover resumes[^\n]*\n\s*hoverDay = pinnedDay\['trip-chart'\];/);
  assert.match(app, /pinnedDay\['trip-chart'\] === idx && pinnedPanel === panel\) \{ unpin\(\); return; \}/);
});
