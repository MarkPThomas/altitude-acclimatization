import test from 'node:test'; import assert from 'node:assert';
import fs from 'node:fs';
import * as C from '../chart.js';
test('narrow maximizes plot width', () => {
  const p = C.chartPad(390);
  assert.deepEqual([p.l, p.r], [44, 26]);
  assert.ok(390 - p.l - p.r >= 320); // was 298 at 52/40
  const w = C.chartPad(800);
  assert.deepEqual([w.l, w.r], [48, 48]);
  const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /@media\(max-width:640px\)\{header,main\{padding:12px 8px\}\.card\{padding:10px\}\}/);
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /altitude-app-v112/);
});
