import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

// v89 breakage (Mark, Dec 17): graphs not appearing, Feeling check-in
// prominent above the graph. Cause class: every tab panel was visible
// until the long async init finally called setTab at its end, so Log
// (first in DOM) sat on top and canvases drew with no/blank data.
test('only Current Trip panels visible in initial HTML', () => {
  for (const m of html.matchAll(/<section[^>]*data-tab-panel="(\w+)"([^>]*)>/g)) {
    if (m[1] === 'current') assert.ok(!/\bhidden\b/.test(m[2]), m[0]);
    else assert.ok(/\bhidden\b/.test(m[2]), m[0]);
  }
  assert.ok(html.includes('id="checkin-card" data-tab-panel="log" hidden'));
  assert.ok(html.indexOf('id="graphs-fold"') < html.indexOf('id="edit-day-fold"'));
  assert.ok(html.indexOf('id="edit-day-fold"') < html.indexOf('data-tab-panel="viewer"'));
  assert.ok(!html.slice(html.indexOf('data-tab-panel="current"'), html.indexOf('data-tab-panel="viewer"')).includes('Feeling check-in'));
});

test('saved tab restored inline before module, setTab early in module', () => {
  const inline = html.indexOf("localStorage.getItem('altitude-tab')");
  const module = html.indexOf('<script type="module"');
  assert.ok(inline > -1 && inline < module);
  const early = app.indexOf('setTab(activeTab); // visibility/order now');
  const init = app.indexOf('(async () => {');
  assert.ok(early > -1 && early < init);
});

test('graph section reopen redraws after layout; SW reload loop guarded', () => {
  assert.match(app, /requestAnimationFrame\(\(\) => \{ drawPanels\(\); renderTrip\(\); \}\)/);
  assert.match(app, /hadController/);
  assert.match(app, /altitude-sw-reload/);
});

test('Save day preserved, sw v99', () => {
  assert.ok(html.includes('>Save day</button>'));
  assert.ok(sw.includes('altitude-app-v122'));
});
