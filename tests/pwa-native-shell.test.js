import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('native shell embeds canonical PWA, Today/Track retained', () => {
  const bundle = read('mobile/src/pwaHtml.ts');
  for (const label of ['Current Trip', 'Trip Viewer', 'Trip Builder',
    'Feeling check-in', 'Connect accounts'])
    assert.ok(bundle.includes(label), label);
  assert.ok(bundle.includes('importmap'));
  assert.ok(bundle.includes('__nativeBridge'));
  assert.ok(!bundle.includes('mock-native'));
  const app = read('mobile/App.tsx');
  assert.ok(app.includes("{ key: 'Today'"));
  assert.ok(app.includes("{ key: 'Altitude'"));
  assert.ok(app.includes("{ key: 'Track'"));
  assert.ok(app.includes("useState<Tab>('Altitude')"));
  assert.ok(!app.includes("screens/Graph"));
  const pkg = JSON.parse(read('mobile/package.json'));
  assert.ok(pkg.dependencies['react-native-webview']);
  assert.ok(pkg.scripts['eas-build-pre-install'].includes('bundle-pwa'));
});
