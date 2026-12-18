import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// Mark, Dec 18: "Be gone!" The ?preview=1 mock-native sticky footer
// (Alt ft / Snapshot now / Test notification) is removed entirely —
// no script tag, no preview file, no bundle stripper left behind.
test('no mock-native sticky footer anywhere in the shell', () => {
  const html = read('index.html');
  assert.ok(!html.includes('mock-native'));
  assert.ok(!html.includes('Mock native'));
  assert.ok(!html.includes('Snapshot now'));
  assert.ok(!html.includes('Test notification'));
  assert.ok(!existsSync(new URL('../preview/mock-native.js', import.meta.url)),
    'preview/mock-native.js deleted');
  assert.ok(!read('mobile/scripts/bundle-pwa.js').includes('mock-native'),
    'bundle script no longer strips a footer that does not exist');
  assert.ok(!read('mobile/src/pwaHtml.ts').includes('mock-native'),
    'phone bundle carries no footer');
  assert.ok(!read('sw.js').includes('mock-native'),
    'service worker precaches no footer');
});
