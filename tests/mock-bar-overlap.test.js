import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const mock = readFileSync(new URL('../preview/mock-native.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('mock-native bottom bar does not hide page bottom (Mark Dec 17)', () => {
  // Bar is fixed bottom in ?preview=1 (Mark's preview URL), so without
  // reserved space it constantly covers whatever is at the bottom.
  assert.match(html, /preview\/mock-native\.js/);
  assert.match(mock, /position:fixed;bottom:0/);
  // Reserve exactly the bar's real height (it wraps on narrow screens).
  assert.match(mock, /const h = bar\.offsetHeight/);
  assert.match(mock, /document\.body\.style\.paddingBottom = h \+ 'px'/);
  // Anchor/focus scrolling also lands clear of the bar.
  assert.match(mock, /document\.documentElement\.style\.scrollPaddingBottom = \(h \+ 8\) \+ 'px'/);
  // Height changes (wrap/resize) re-sync the reserved space.
  assert.match(mock, /new ResizeObserver\(syncBarSpace\)\.observe\(bar\)/);
  assert.match(mock, /addEventListener\('resize', syncBarSpace\)/);
  assert.ok(mock.indexOf('appendChild(bar)') < mock.indexOf('syncBarSpace()'),
    'space synced after bar is in the DOM (offsetHeight valid)');
});
