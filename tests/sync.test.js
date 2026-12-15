import { test } from 'node:test'; import assert from 'node:assert';
import { envelope, tombstone, winner, mergeRecords, mergeCollections, pruneTombstones,
  Outbox, memoryStorage, LocalOnlyAdapter, SupabaseAdapter, SyncEngine,
  makeSyncBundle, parseSyncBundle, liveRecords } from '../sync.js';
const r = (id, updatedAt, extra={}) => ({ id, updatedAt, createdAt: updatedAt, deletedAt: null, deviceId: 'd1', ...extra });
test('envelope fills id/timestamps/device', () => {
  const e = envelope({ spo2: 90 }, { deviceId: 'phone', collection: 'entries' });
  assert.ok(e.id.length >= 32); assert.equal(e.deviceId, 'phone');
  assert.equal(e.collection, 'entries'); assert.equal(e.deletedAt, null); assert.ok(e.createdAt); });
test('LWW: newer wins regardless of order', () => {
  const a = r('1','2026-12-14T10:00:00Z',{v:1}), b = r('1','2026-12-14T11:00:00Z',{v:2});
  assert.equal(winner(a,b).v, 2); assert.equal(winner(b,a).v, 2); });
test('tombstone beats same-time and older edits; newer edit resurrects', () => {
  const edit = r('1','2026-12-14T10:00:00Z'), del = tombstone(edit,{now:'2026-12-14T10:00:00Z'});
  assert.ok(winner(edit,del).deletedAt);
  const later = r('1','2026-12-14T12:00:00Z');
  assert.equal(winner(del,later).deletedAt, null); });
test('mergeRecords dedupes + keeps tombstones; liveRecords filters', () => {
  const m = mergeRecords([r('1','2026-12-14T10:00:00Z'), r('2','2026-12-14T10:00:00Z')],
    [tombstone(r('2','2026-12-14T09:00:00Z'),{now:'2026-12-14T11:00:00Z'}), r('3','2026-12-14T10:00:00Z')]);
  assert.equal(m.length, 3); assert.deepEqual(liveRecords(m).map(x=>x.id), ['1','3']); });
test('mergeCollections + pruneTombstones 90d', () => {
  const old = tombstone(r('9','2026-01-01T00:00:00Z'),{now:'2026-01-02T00:00:00Z'});
  const m = mergeCollections({entries:[old]}, {entries:[r('8','2026-12-14T00:00:00Z')]});
  assert.equal(pruneTombstones(m.entries,{now:Date.parse('2026-12-14T00:00:00Z')}).length, 1); });
test('outbox dedupes, persists, acks', async () => {
  const storage = memoryStorage(); const o = new Outbox(storage); await o.load();
  await o.enqueue(r('1','2026-12-14T10:00:00Z',{collection:'entries'}));
  await o.enqueue(r('1','2026-12-14T11:00:00Z',{collection:'entries'}));
  assert.equal(o.pending, 1);
  const o2 = new Outbox(storage); await o2.load(); assert.equal(o2.pending, 1);
  await o2.ack(['1']); assert.equal(o2.pending, 0); });
test('local-only engine: changes queue, syncNow sends nothing', async () => {
  const e = new SyncEngine({ deviceId: 'phone' }); await e.init();
  await e.recordChange({ id: 'a', v: 1 }, 'entries');
  await e.recordDelete({ id: 'b' }, 'entries');
  assert.equal(e.status().pending, 2); assert.match(e.status().label, /local-only/);
  const res = await e.syncNow([]); assert.equal(res.pushed, 0); assert.equal(e.status().pending, 2); });
test('supabase adapter disabled without config; enabled pushes/pulls via fetch', async () => {
  assert.equal(new SupabaseAdapter({}).enabled, false);
  const calls = [];
  const fetchImpl = async (url, opts={}) => { calls.push([url, opts]);
    return { ok: true, status: 200, json: async () => [r('x','2026-12-14T00:00:00Z')] }; };
  const a = new SupabaseAdapter({ url: 'https://p.supabase.co', anonKey: 'anon', table: 't', fetchImpl });
  assert.equal(a.enabled, true);
  const { acked } = await a.push([r('1','2026-12-14T10:00:00Z')]); assert.deepEqual(acked, ['1']);
  assert.match(calls[0][0], /rest\/v1\/t/); assert.equal(calls[0][1].headers.apikey, 'anon');
  assert.equal((await a.pull('2026-12-01T00:00:00Z')).length, 1); });
test('engine syncNow with enabled adapter acks + merges', async () => {
  const fetchImpl = async (url, opts={}) => ({ ok: true, status: 200,
    json: async () => opts.method === 'POST' ? [] : [r('remote','2026-12-14T12:00:00Z')] });
  const e = new SyncEngine({ deviceId: 'phone',
    adapter: new SupabaseAdapter({ url: 'https://p.supabase.co', anonKey: 'k', table: 't', fetchImpl }) });
  await e.init(); await e.recordChange({ id: 'local' }, 'entries');
  const res = await e.syncNow([r('local','2026-12-14T10:00:00Z')]);
  assert.equal(res.pushed, 1); assert.equal(e.status().pending, 0);
  assert.deepEqual(res.merged.map(x=>x.id).sort(), ['local','remote']); });
test('bundle round-trip includes tombstones + outbox', async () => {
  const e = new SyncEngine({ deviceId: 'phone' }); await e.init();
  await e.recordDelete({ id: 'gone' }, 'entries');
  const b = makeSyncBundle({ entries: [tombstone(r('gone','2026-12-14T09:00:00Z'),{now:'2026-12-14T10:00:00Z'})] }, e);
  const p = parseSyncBundle(JSON.stringify(b));
  assert.ok(p.collections.entries[0].deletedAt); assert.equal(p.sync.outbox.items.length, 1);
  const e2 = new SyncEngine({}); await e2.init(); await e2.importState(p.sync);
  assert.equal(e2.status().pending, 1); });
