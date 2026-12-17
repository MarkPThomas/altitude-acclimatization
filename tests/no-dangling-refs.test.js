import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
test('every #id referenced in app.js exists in index.html', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  const refs = new Set([...app.matchAll(/\$\('#([a-zA-Z0-9_-]+)'\)/g)].map(m => m[1]));
  assert.deepEqual([...refs].filter(r => !ids.has(r)), []);
});

test('banned: Load seeded trips button/UI removed (auto-seed internal only)', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(!html.includes('seed-trips') && !/load seeded trips/i.test(html));
  assert.ok(!app.includes('seed-trips') && !/load seeded trips/i.test(app));
  assert.ok(app.includes('loadTripSeed')); // first-install auto-seed retained
});

test('banned: Load Leadville seed data button removed (no dev mode; auto-seed internal only)', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(!/load leadville seed/i.test(html) && !html.includes('id="seed"'));
  assert.ok(!/load leadville seed/i.test(app) && !app.includes('loadSeed'));
});

test('banned: offline-first/spreadsheet-model header text removed everywhere UI', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const banned of ['Offline-first log', 'spreadsheet model', 'one signal among several',
      'symptoms and trends override', 'store-kind', 'Storage: ${']) {
    assert.ok(!html.includes(banned), `index.html still has: ${banned}`);
    assert.ok(!app.includes(banned), `app.js still has: ${banned}`);
  }
});

test('banned: Sleep/max ft blank-max edits-persist text removed everywhere UI', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const banned of ['Sleep/max in', 'Blank max = sleep', 'Edits persist on-device']) {
    assert.ok(!html.includes(banned), `index.html still has: ${banned}`);
    assert.ok(!app.includes(banned), `app.js still has: ${banned}`);
  }
});

test('banned: Edit Day explanatory paragraph removed everywhere UI', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const banned of ['Actual overrides planned for that date in the merged model',
      'Click a day in the graph to pin it and fill this form',
      'SpO2/HR/PI/HRV/resting-HR edits save as manual']) {
    assert.ok(!html.includes(banned), `index.html still has: ${banned}`);
    assert.ok(!app.includes(banned), `app.js still has: ${banned}`);
  }
});
