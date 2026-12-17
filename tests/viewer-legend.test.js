import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../chart.js';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const viewer = html.slice(html.indexOf('data-tab-panel="viewer"'), html.indexOf('data-tab-panel="builder"'));

test('viewer legend: no accordion, points row separate from derived row', () => {
  assert.ok(!viewer.includes('<details'), 'no accordion in viewer');
  assert.ok(!viewer.includes('layer-toggles-clone'));
  const points = viewer.slice(viewer.indexOf('data-viewer-legend="points"'), viewer.indexOf('data-viewer-legend="derived"'));
  const derived = viewer.slice(viewer.indexOf('data-viewer-legend="derived"'));
  for (const l of ['sleep','highpoint']) assert.ok(points.includes(`data-layer="${l}"`), l);
  for (const l of ['sa','ca','aa']) assert.ok(derived.includes(`data-layer="${l}"`), l);
  assert.ok(!points.includes('data-layer="sa"'));
  // One style each: no provenance variants in viewer legend
  assert.ok(!/recorded \/ assumed \/ planned|half-|hollow-/.test(viewer));
  assert.ok(!app.includes('layer-toggles-clone'));
});

test('viewer nodes/tooltip uniform filled, no provenance wording', () => {
  const merged = [{ date:'2027-02-01', instanceSleepFt:9000, instanceMaxFt:11000,
    plannedSleepFt:9000, plannedMaxFt:11000, source:'seed-assumed' }];
  const nodes = C.dayNodes(merged, { today:'2026-12-17', solidLines:true });
  assert.ok(nodes.length === 2 && nodes.every(n => n.kind === 'recorded'));
  const d = C.buildDayDetail(merged[0], { today:'2026-12-17', solidLines:true, saFt:12000 });
  assert.ok(!/recorded|assumed|planned/.test(d.title + d.lines.join(' ')), d.title + d.lines);
  assert.ok(d.swatches.slice(0,2).every(s => s.pattern === 'filled'));
  // Current trip keeps variants
  const cur = C.buildDayDetail(merged[0], { today:'2026-12-17' });
  assert.match(cur.title, /planned/);
});

test('viewer legend lines: sleep+highpoint grouped, derived each own line', () => {
  // Points row stays a wrapping flex row (sleep + highpoint together);
  // derived row stacks so SA / CA / AA each get a separate line.
  assert.match(css, /\.viewer-legend-row\{display:flex;flex-wrap:wrap/);
  assert.match(css, /\.viewer-legend-row\[data-viewer-legend="derived"\]\{flex-direction:column;align-items:flex-start/);
  assert.ok(!/data-viewer-legend="points"\]\{flex-direction:column/.test(css));
});
