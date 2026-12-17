import test from 'node:test'; import assert from 'node:assert';
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('phone rotation: landscape allowed, full-width graphs, redraw on rotate', () => {
  // Installed PWA and native build both allow landscape.
  assert.equal(JSON.parse(read('manifest.webmanifest')).orientation, 'any');
  assert.equal(JSON.parse(read('mobile/app.json')).expo.orientation, 'default');
  // Landscape phone CSS: no 880px cap, safe-area padding, vh-sized panels.
  const css = read('styles.css');
  assert.match(css, /@media\(orientation:landscape\) and \(max-height:500px\)/);
  assert.match(css, /header,main\{max-width:none;padding:6px max\(8px,env\(safe-area-inset-right\)\)/);
  for (const id of ['trip-chart', 'spo2-chart', 'strain-chart', 'feeling-chart', 'viewer-chart'])
    assert.match(css, new RegExp('#' + id + '\\{height:min\\(\\d+vh,\\d+px\\)\\}'));
  // Every rotation signal coalesces into one next-frame redraw, so canvas
  // backing stores match the settled landscape/portrait layout.
  const app = read('app.js');
  assert.match(app, /function scheduleRedraw\(\)/);
  assert.match(app, /requestAnimationFrame\(\(\) => \{ redrawQueued = false; render\(\); \}\)/);
  for (const ev of ["addEventListener('resize', scheduleRedraw)",
                    "addEventListener('orientationchange', scheduleRedraw)",
                    "screen.orientation?.addEventListener?.('change', scheduleRedraw)",
                    "visualViewport?.addEventListener?.('resize', scheduleRedraw)"])
    assert.ok(app.includes(ev), ev);
  assert.ok(!app.includes("addEventListener('resize', render)"));
  assert.match(read('sw.js'), /altitude-app-v119/);
});
