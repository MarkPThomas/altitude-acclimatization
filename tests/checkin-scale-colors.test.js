import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('check-in 1-5 ratings color-coded green to red, outline unselected, fill selected', () => {
  // Spectrum: 1 green, 2 yellow-green, 3 yellow, 4 orange, 5 red.
  assert.match(css, /button\[data-value="1"\]\{--scale:#177a3a;--scale-fg:#fff\}/);
  assert.match(css, /button\[data-value="2"\]\{--scale:#86b93c;--scale-fg:#1a2405\}/);
  assert.match(css, /button\[data-value="3"\]\{--scale:#e3b505;--scale-fg:#2a2100\}/);
  assert.match(css, /button\[data-value="4"\]\{--scale:#e67e22;--scale-fg:#241300\}/);
  assert.match(css, /button\[data-value="5"\]\{--scale:#c62828;--scale-fg:#fff\}/);
  // Unselected: colored outline + light tint, inherited (theme) number color.
  assert.match(css, /\.scale-btns button\{[^}]*background:color-mix\(in srgb,var\(--scale\) 14%,transparent\);color:inherit;border:3px solid var\(--scale\)\}/);
  // Selected: full fill with per-value readable foreground + strong outline.
  assert.match(css, /\.scale-btns button\[aria-pressed="true"\]\{background:var\(--scale\);color:var\(--scale-fg\);outline:3px solid var\(--fg\)/);
  assert.match(css, /\.scale-btns button:focus-visible\{outline:3px solid var\(--acc\)/);
  assert.match(sw, /altitude-app-v115/);
});
