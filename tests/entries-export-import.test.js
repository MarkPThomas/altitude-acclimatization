import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('export buttons use parallel wording', () => {
  for (const label of ['Export everything (JSON)', 'Export entries (CSV)', 'Export check-ins (CSV)'])
    assert.ok(html.includes(`>${label}</button>`), label);
  assert.ok(!html.includes('entries+trips+days'));
});

test('no user-facing sync status line', () => {
  assert.ok(!html.includes('sync-status'));
  assert.ok(!html.includes('local-only'));
  assert.ok(!app.includes('renderSyncStatus'));
});

test('import label explains everything vs entries vs check-ins, no bundle jargon', () => {
  assert.ok(html.includes('Import a file exported above: everything (JSON), entries (JSON or CSV), or check-ins (CSV).'));
  assert.ok(!/bundle/i.test(html));
});

test('file dialogs open from buttons only, never label text/space', () => {
  assert.ok(!/<label>[^<]*<input type="file"/.test(html), 'no label-wrapped file input');
  for (const id of ['import', 'activity-import', 'garmin-json-import']) {
    assert.ok(html.includes(`data-file-for="${id}"`), id);
    assert.ok(new RegExp(`<input type="file" id="${id}"[^>]*hidden>`).test(html), id + ' hidden');
  }
  assert.ok(app.includes("querySelectorAll('[data-file-for]')"));
});

test('sw version bumped', () => assert.ok(sw.includes('altitude-app-v121')));
