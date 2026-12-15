import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
test('every #id referenced in app.js exists in index.html', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  const refs = new Set([...app.matchAll(/\$\('#([a-zA-Z0-9_-]+)'\)/g)].map(m => m[1]));
  assert.deepEqual([...refs].filter(r => !ids.has(r)), []);
});
