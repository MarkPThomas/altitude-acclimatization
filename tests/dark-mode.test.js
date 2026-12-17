import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// Mark, Dec 17: phone build should look dark like Chrome. The PWA is
// scheme-aware (dark default, light on request). Expo
// userInterfaceStyle:'dark' does NOT force Android WebView's
// prefers-color-scheme (follows phone system theme — light phone got
// light palette, Dec 17), so the phone bundle carries a dark override
// after styles.css. No theme
// toggle exists and none was added (unasked UI).
test('phone shell forces dark; PWA follows prefers-color-scheme', () => {
  const cfg = JSON.parse(read('mobile/app.json')).expo;
  assert.equal(cfg.userInterfaceStyle, 'dark');
  const css = read('styles.css');
  assert.match(css, /color-scheme:light dark/);
  assert.match(css, /@media\(prefers-color-scheme:light\)/);
  const html = read('index.html');
  assert.match(html, /theme-color" media="\(prefers-color-scheme: dark\)"/);
  assert.match(html, /theme-color" media="\(prefers-color-scheme: light\)"/);
  assert.ok(!/theme-toggle|dark-mode-toggle/.test(html), 'no unasked toggle');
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

test('dark and light palettes meet WCAG AA text contrast', () => {
  const css = read('styles.css');
  const dark = vars(css.match(/:root\{([^}]*)\}/)[1]);
  const light = { ...dark,
    ...vars(css.match(/prefers-color-scheme:light\)\{:root\{([^}]*)\}/)[1]) };
  for (const [name, v] of [['dark', dark], ['light', light]]) {
    assert.ok(contrast(v.fg, v.bg) >= 4.5, `${name} fg/bg`);
    assert.ok(contrast(v.fg, v.card) >= 4.5, `${name} fg/card`);
    assert.ok(contrast(v.mut, v.card) >= 4.5, `${name} mut/card`);
    assert.ok(contrast(v.warn, v.card) >= 4.5, `${name} warn/card`);
  }
  assert.ok(contrast('#ffffff', dark.acc) >= 4.5, 'white on accent buttons');
  // Canvas axis gray on the dark card (chart.js #888).
  assert.ok(contrast('#888888', dark.card) >= 4.5, 'axis gray on dark card');
});

test('sw version bumped', () => assert.match(read('sw.js'), /altitude-app-v119/));

test('phone bundle forces dark palette regardless of system theme', () => {
  const bundle = readFileSync(new URL('../mobile/scripts/bundle-pwa.js', import.meta.url), 'utf8');
  assert.match(bundle, /color-scheme:dark;--bg:#101418/);
  const pwaHtml = readFileSync(new URL('../mobile/src/pwaHtml.ts', import.meta.url), 'utf8');
  // Override must come AFTER the light media block to win the cascade.
  assert.ok(pwaHtml.indexOf('prefers-color-scheme:light') <
    pwaHtml.indexOf('color-scheme:dark;--bg:#101418'),
    'dark override after light block in bundled html');
});
