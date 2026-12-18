import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('two-column layouts: text stacks on phones, numeric stays paired', () => {
  // Text/general columns need ~240px each: two fit only with ~492px of
  // content (laptop/small tablet), never squeezed onto a portrait phone.
  assert.match(css, /\.grid\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,240px\),1fr\)\)/);
  // Connect service columns need a little more (~260px) before pairing.
  assert.match(css, /#connect-accounts \.grid\{[^}]*grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,260px\),1fr\)\)\}/);
  // Phone breakpoint: the grid becomes two half columns, but text/date/
  // select fields span both (one per row) while short numeric/time
  // fields keep their pairing. A lone field stays full width.
  const phone = css.slice(css.indexOf('@media(max-width:640px){\n .grid{'));
  assert.match(phone, /\.grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  assert.match(phone, /\.grid>div:has\(>input:not\(\[type=number\]\):not\(\[type=time\]\),>select,>textarea\),\s*\.grid>div:only-child\{grid-column:span 2\}/);
  // Connect stacking is governed by its 260px minimum, not the span rule.
  assert.match(css, /#connect-accounts \.grid>div\{grid-column:auto\}/);
  // Builder rows: date/camp/high-point text full width on phones,
  // sleep/max numeric paired, delete full width.
  assert.match(css, /@media\(max-width:640px\)\{\.builder-row\{grid-template-columns:1fr 1fr\}\s*\.builder-row>:nth-child\(1\),\.builder-row>:nth-child\(2\),\.builder-row>:nth-child\(3\),\s*\.builder-row>button\{grid-column:span 2\}\}/);
  // No stale two-column phone layout remains for feeling categories.
  assert.doesNotMatch(css, /#feeling-categories\{grid-template-columns:repeat\(2,/);
  assert.match(sw, /altitude-app-v120/);
});
