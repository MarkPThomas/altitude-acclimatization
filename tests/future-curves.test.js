import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SERIES_STYLE, LAYER_SWATCHES, PAST_FUTURE_STYLE, FUTURE_LINE_STYLE } from '../chart.js';

test('AA thicker, near SA/CA (Mark Dec 17)', () => {
  assert.equal(SERIES_STYLE.aa.width, 2.5);
  assert.ok(SERIES_STYLE.aa.width >= SERIES_STYLE.sa.width * 0.7);
  assert.equal(SERIES_STYLE.aa.alpha, 0.75);
  assert.deepEqual(
    { width: LAYER_SWATCHES.aa.width, alpha: LAYER_SWATCHES.aa.alpha },
    { width: 2.5, alpha: 0.75 });
});

test('future curves keep color, not thin gray', () => {
  assert.ok(PAST_FUTURE_STYLE.futureGrayMix <= 0.35);
  assert.ok(PAST_FUTURE_STYLE.futureAlpha >= 0.8);
  assert.ok(PAST_FUTURE_STYLE.futureWidthScale >= 0.85);
});

test('future sleep dashed, highpoint dotted, thicker, light fill below', () => {
  assert.deepEqual(FUTURE_LINE_STYLE.sleep.dash, [7, 4]);
  assert.deepEqual(FUTURE_LINE_STYLE.highpoint.dash, [0.1, 5]);
  assert.ok(FUTURE_LINE_STYLE.sleep.width >= 2.25);
  assert.ok(FUTURE_LINE_STYLE.highpoint.width >= 2.5);
  for (const k of ['sleep', 'highpoint']) {
    assert.ok(FUTURE_LINE_STYLE[k].fillAlpha > 0 && FUTURE_LINE_STYLE[k].fillAlpha <= 0.12);
    assert.deepEqual(LAYER_SWATCHES[k].dash, FUTURE_LINE_STYLE[k].dash);
    assert.equal(LAYER_SWATCHES[k].width, FUTURE_LINE_STYLE[k].width);
  }
  const chart = readFileSync(new URL('../chart.js', import.meta.url), 'utf8');
  assert.equal(chart.split('fillToY: pad.t + ih').length - 1, 4);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /legend-swatch dashed" data-swatch="sleep"/);
  assert.match(html, /legend-swatch dotted" data-swatch="highpoint"/);
  assert.match(html, /data-swatch="aa" style="--sw:#5b8db8;--sww:2\.5px"/);
});
