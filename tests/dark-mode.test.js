import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// Mark, Dec 17-18: dark everywhere. Installed build was forced dark,
// but web PWA still followed system light. No light palette, no
// prefers-color-scheme branch, no unasked theme toggle.
test('web PWA and phone shell force dark', () => {
  const cfg = JSON.parse(read('mobile/app.json')).expo;
  assert.equal(cfg.userInterfaceStyle, 'dark');
  const css = read('styles.css');
  assert.match(css, /color-scheme:dark;/);
  assert.doesNotMatch(css, /prefers-color-scheme|color-scheme:light|--bg:#f6f8fa/);
  const html = read('index.html');
  assert.match(html, /<meta name="theme-color" content="#101418">/);
  assert.doesNotMatch(html, /prefers-color-scheme|#f6f8fa/);
  assert.ok(!/theme-toggle|dark-mode-toggle/.test(html), 'no unasked toggle');
  // v121: Mark still saw light seconds after v120 push (Pages deploy
  // lag / cached light styles.css). Inline dark paint after the
  // stylesheet link wins over stale CSS; versioned href busts HTTP
  // cache; visible stamp proves which shell is running.
  assert.match(html, /href="styles\.css\?v=122"/);
  assert.ok(html.indexOf('styles.css?v=122') < html.indexOf(':root{color-scheme:dark'),
    'inline dark paint after stylesheet link');
  assert.match(html, /id="app-version"[^>]*>v125</);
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

test('dark palette meets WCAG AA text contrast', () => {
  const css = read('styles.css');
  const dark = vars(css.match(/:root\{([^}]*)\}/)[1]);
  for (const [name, v] of [['dark', dark]]) {
    assert.ok(contrast(v.fg, v.bg) >= 4.5, `${name} fg/bg`);
    assert.ok(contrast(v.fg, v.card) >= 4.5, `${name} fg/card`);
    assert.ok(contrast(v.mut, v.card) >= 4.5, `${name} mut/card`);
    assert.ok(contrast(v.warn, v.card) >= 4.5, `${name} warn/card`);
  }
  assert.ok(contrast('#ffffff', dark.acc) >= 4.5, 'white on accent buttons');
  // Canvas axis gray on the dark card (chart.js #888).
  assert.ok(contrast('#888888', dark.card) >= 4.5, 'axis gray on dark card');
});

test('sw version bumped', () => assert.match(read('sw.js'), /altitude-app-v125/));

test('phone bundle forces dark palette regardless of system theme', () => {
  const bundle = readFileSync(new URL('../mobile/scripts/bundle-pwa.js', import.meta.url), 'utf8');
  assert.match(bundle, /color-scheme:dark;--bg:#101418/);
  const pwaHtml = readFileSync(new URL('../mobile/src/pwaHtml.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(pwaHtml, /prefers-color-scheme:light|--bg:#f6f8fa/);
  assert.match(pwaHtml, /color-scheme:dark;--bg:#101418/);
});
