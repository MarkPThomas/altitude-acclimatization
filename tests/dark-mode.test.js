import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// Mark, Dec 28: follow system theme everywhere — browser PWA and
// native WebView both light/dark via prefers-color-scheme, no toggle.
test('web PWA and phone shell follow system theme', () => {
  const cfg = JSON.parse(read('mobile/app.json')).expo;
  assert.equal(cfg.userInterfaceStyle, 'automatic');
  const css = read('styles.css');
  assert.match(css, /color-scheme:light dark;/);
  assert.match(css, /@media \(prefers-color-scheme:dark\)/);
  const html = read('index.html');
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  assert.match(html, /theme-color" media="\(prefers-color-scheme: light\)"/);
  assert.match(html, /theme-color" media="\(prefers-color-scheme: dark\)"/);
  assert.ok(!/theme-toggle|dark-mode-toggle/.test(html), 'no unasked toggle');
  assert.match(html, /href="styles\.css\?v=127"/);
  assert.match(html, /id="app-version"[^>]*>v128</);
  const app = read('mobile/App.tsx');
  assert.match(app, /useColorScheme/);
  assert.match(app, /StatusBar style="auto"/);
  const pwa = read('mobile/src/screens/Pwa.tsx');
  assert.match(pwa, /forceDarkOn=\{false\}/);
  assert.match(pwa, /useColorScheme/);
});

function lum(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const vars = block => Object.fromEntries(
  [...block.matchAll(/--(\w+):(#[0-9a-fA-F]+)/g)].map(m => [m[1], m[2]]));

test('light and dark palettes meet WCAG AA text contrast', () => {
  const css = read('styles.css');
  const light = vars(css.match(/:root\{([^}]*)}/)[1]);
  const dark = vars(css.match(
    /@media \(prefers-color-scheme:dark\)\{:root\{([^}]*)}/)[1]);
  for (const [name, v] of [['light', light], ['dark', dark]]) {
    assert.ok(contrast(v.fg, v.bg) >= 4.5, `${name} fg/bg`);
    assert.ok(contrast(v.fg, v.card) >= 4.5, `${name} fg/card`);
    assert.ok(contrast(v.mut, v.card) >= 4.5, `${name} mut/card`);
    assert.ok(contrast(v.mut, v.bg) >= 4.5, `${name} mut/bg`);
    assert.ok(contrast(v.warn, v.card) >= 4.5, `${name} warn/card`);
    assert.ok(contrast('#ffffff', v.acc) >= 4.5, `${name} white on accent`);
  }
});

test('sw version bumped', () => assert.match(read('sw.js'), /altitude-app-v128/));

test('phone bundle follows system theme, no dark override', () => {
  const bundle = read('mobile/scripts/bundle-pwa.js');
  assert.doesNotMatch(bundle, /color-scheme:dark;--bg:#101418/);
  const pwaHtml = read('mobile/src/pwaHtml.ts');
  assert.match(pwaHtml, /prefers-color-scheme:dark/);
  assert.match(pwaHtml, /color-scheme:light dark/);
  assert.doesNotMatch(pwaHtml, /:root\{color-scheme:dark;--bg:#101418;--fg:#e8ecef;--mut:#9aa7b1;--warn:#ff7b72;--card:#1a2129\}<\/style>/);
});
