// Icon presentation: v2 mountains+red-blood-cells everywhere a phone
// or browser shows the app (manifest, home screen, tab, Expo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('manifest has any + maskable icons and theme', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  const by = Object.fromEntries(m.icons.map(i => [i.src, i]));
  // Live entries are embedded-raster SVG: the GitHub snapshot push is
  // UTF-8 only and the App cannot write .github/workflows, so PNGs
  // (generated locally + icon-source.b64 + icons.yml) cannot be
  // materialized on Pages yet. SVG sizes:any passes Chromium's
  // installable-icon check; swap in icon-192/512/maskable PNG entries
  // once the workflow lands.
  assert.equal(by['icon.svg'].purpose, 'any');
  assert.equal(by['icon-maskable.svg'].purpose, 'maskable');
  assert.equal(m.theme_color, '#0e1d3e');
  assert.equal(m.background_color, '#0e1d3e');
});

test('index head: favicon, apple-touch-icon, theme-color', () => {
  const h = read('index.html');
  assert.match(h, /rel="apple-touch-icon" href="apple-touch-icon\.png"/);
  assert.match(h, /rel="icon" href="favicon-32\.png"/);
  assert.match(h, /name="theme-color" media="\(prefers-color-scheme: dark\)" content="#101418"/);
});

test('icon-source.b64 decodes to a 512x512 PNG', () => {
  const buf = Buffer.from(read('icon-source.b64'), 'base64');
  assert.equal(buf.subarray(1, 4).toString(), 'PNG');
  assert.equal(buf.readUInt32BE(16), 512);
  assert.equal(buf.readUInt32BE(20), 512);
});

test('expo icon/splash/adaptive point at assets', () => {
  const e = JSON.parse(read('mobile/app.json')).expo;
  assert.equal(e.icon, './assets/icon.png');
  assert.equal(e.splash.image, './assets/splash-icon.png');
  assert.equal(e.android.adaptiveIcon.foregroundImage, './assets/adaptive-icon.png');
});
