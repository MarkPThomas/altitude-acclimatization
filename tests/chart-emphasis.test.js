import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SERIES_STYLE } from '../chart.js';

test('SA/CA prominent, AA secondary thin/faded visible by default', () => {
  assert.equal(SERIES_STYLE.sa.defaultOn, true);
  assert.equal(SERIES_STYLE.ca.defaultOn, true);
  assert.equal(SERIES_STYLE.aa.defaultOn, true);
  assert.ok(SERIES_STYLE.sa.width > SERIES_STYLE.aa.width * 2);
  assert.ok(SERIES_STYLE.ca.width > SERIES_STYLE.aa.width * 2);
  assert.ok(SERIES_STYLE.aa.alpha < 0.6);
  assert.match(SERIES_STYLE.sa.label, /can sleep at/);
  assert.match(SERIES_STYLE.ca.label, /can climb to/);
});
test('legend order SA, CA, sleep/highpoint, AA last; AA toggle checked', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const trip = html.slice(html.indexOf('Current Trip — model vs logged'));
  const order = ['data-layer="sa"', 'data-layer="ca"',
    'data-layer="sleep"', 'data-layer="aa"'].map(x => trip.indexOf(x));
  assert.ok(order.every(v => v >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(html, /id="show-sa" data-layer="sa" checked/);
  assert.match(html, /id="show-ca" data-layer="ca" checked/);
  assert.match(html, /id="show-aa" data-layer="aa" checked/);
});
