// @ts-check
/**
 * @typedef {Record<string, any> & {id: string, collection?: string|null,
 *   createdAt?: string|null, updatedAt?: string|null, deletedAt?: string|null,
 *   deviceId?: string}} SyncRecord
 * @typedef {SyncRecord & {collection: string|null, createdAt: string,
 *   updatedAt: string, deletedAt: string|null, deviceId: string}} SyncEnvelope
 * @typedef {Record<string, SyncRecord[]>} SyncCollections
 * @typedef {{load: () => Promise<any>, save: (value: any) => Promise<void>}} OutboxStorage
 * @typedef {{mode: string, online: boolean, label: string,
 *   pending?: number, lastSyncAt?: string|null}} SyncStatus
 * @typedef {{name: string, enabled: boolean,
 *   push: (records: SyncRecord[]) => Promise<{acked: string[], note?: string}>,
 *   pull: (sinceIso?: string|null) => Promise<SyncRecord[]>,
 *   status: () => SyncStatus}} SyncAdapter
 * @typedef {{syncVersion: number, exportedAt: string,
 *   collections: SyncCollections, sync: any}} SyncBundle
 */
// Sync-ready layer: fully offline by default, cloud optional later (see SYNC.md).
// Pure merge logic + persisted outbox + adapter interface. No keys, no network
// unless a configured adapter is explicitly enabled by the user.
/** @type {() => string} */
export const newUuid = () => globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
const iso = v => v ? new Date(v).toISOString() : null;
/** @param {Storage|undefined} [storage] @param {string} [key]
 *  @returns {string} */
export function getDeviceId(storage = globalThis.localStorage, key = 'sync-device-id') {
  try { let id = storage?.getItem(key); if (!id) { id = newUuid(); storage?.setItem(key, id); } return id; }
  catch { return 'unknown-device'; }
}
// Record envelope: every syncable record carries these fields.
/** @param {Record<string, any>} record
 *  @param {{deviceId?: string, now?: string,
 *    collection?: string|null}} [opts] @returns {SyncEnvelope} */
export function envelope(record, { deviceId = 'unknown-device', now = new Date().toISOString(), collection = null } = {}) {
  return { ...record, id: record.id || newUuid(), collection: record.collection ?? collection,
    createdAt: iso(record.createdAt) || now, updatedAt: iso(record.updatedAt) || now,
    deletedAt: iso(record.deletedAt) || null, deviceId: record.deviceId || deviceId };
}
/** @type {(r: Record<string, any>, opts?: {deviceId?: string, now?: string})
 *    => Record<string, any>} */
export const touch = (r, { deviceId, now = new Date().toISOString() } = {}) =>
  ({ ...r, updatedAt: now, ...(deviceId ? { deviceId } : {}) });
/** @type {(r: Record<string, any>, opts?: {deviceId?: string, now?: string})
 *    => Record<string, any>} */
export const tombstone = (r, { deviceId, now = new Date().toISOString() } = {}) =>
  ({ ...r, deletedAt: now, updatedAt: now, ...(deviceId ? { deviceId } : {}) });
/** @type {(r: SyncRecord|null|undefined) => boolean} */
export const isTombstone = r => !!r?.deletedAt;
/** @type {(rs: SyncRecord[]) => SyncRecord[]} */
export const liveRecords = rs => rs.filter(r => !isTombstone(r));

// Last-write-wins per record. Tombstone beats an edit at same/older updatedAt;
// a strictly newer edit resurrects. Deterministic deviceId tiebreak.
/** @param {SyncRecord|null|undefined} a
 *  @param {SyncRecord|null|undefined} b
 *  @returns {SyncRecord|null|undefined} */
export function winner(a, b) {
  if (!a) return b; if (!b) return a;
  const ta = Date.parse(/** @type {any} */ (a.updatedAt || 0)),
    tb = Date.parse(/** @type {any} */ (b.updatedAt || 0));
  if (ta !== tb) return ta > tb ? a : b;
  if (isTombstone(a) !== isTombstone(b)) return isTombstone(a) ? a : b;
  return String(a.deviceId || '') >= String(b.deviceId || '') ? a : b;
}
/** @param {SyncRecord[]} [local] @param {SyncRecord[]} [remote]
 *  @returns {SyncRecord[]} */
export function mergeRecords(local = [], remote = []) {
  const byId = new Map();
  for (const r of [...local, ...remote]) if (r?.id) byId.set(r.id, winner(byId.get(r.id), r));
  return [...byId.values()].sort((x, y) => String(x.id).localeCompare(String(y.id)));
}
/** @param {SyncCollections} [local] @param {SyncCollections} [remote]
 *  @returns {SyncCollections} */
export function mergeCollections(local = {}, remote = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)]))
    out[k] = mergeRecords(local[k] || [], remote[k] || []);
  return out;
}
// Drop tombstones older than retention (default 90 days, per SYNC.md).
/** @param {SyncRecord[]} records
 *  @param {{now?: number, retentionDays?: number}} [opts]
 *  @returns {SyncRecord[]} */
export function pruneTombstones(records, { now = Date.now(), retentionDays = 90 } = {}) {
  const cut = now - retentionDays * 864e5;
  return records.filter(r => !isTombstone(r) || Date.parse(r.deletedAt) > cut);
}

// --- Outbox: persisted queue of pending changes, deduped by collection+id ---
export class Outbox {
  /** @type {OutboxStorage} */ storage;
  /** @type {SyncRecord[]} */ items;
  /** @param {OutboxStorage} [storage] */
  constructor(storage = memoryStorage()) { this.storage = storage; this.items = []; }
  async load() { this.items = (await this.storage.load()) || []; return this.items; }
  async persist() { await this.storage.save(this.items); }
  /** @param {SyncRecord} record @returns {Promise<number>} */
  async enqueue(record) {
    const key = `${record.collection || ''}:${record.id}`;
    this.items = this.items.filter(i => `${i.collection || ''}:${i.id}` !== key);
    this.items.push(record); await this.persist(); return this.items.length;
  }
  /** @param {string[]} ids @returns {Promise<void>} */
  async ack(ids) { const s = new Set(ids); this.items = this.items.filter(i => !s.has(i.id)); await this.persist(); }
  get pending() { return this.items.length; }
  serialize() { return { items: this.items }; }
  /** @param {{items?: SyncRecord[]}|null|undefined} state
   *  @returns {Promise<void>} */
  async restore(state) { this.items = state?.items || []; await this.persist(); }
}
/** @returns {OutboxStorage} */
export function memoryStorage() { let v = null;
  return { async load() { return v ? structuredClone(v) : null; },
           async save(x) { v = structuredClone(x); } }; }
// IndexedDB-backed storage (own DB so app schema versions stay untouched).
/** @param {string} dbName @param {string} [key]
 *  @returns {OutboxStorage} */
export function indexedDbStorage(dbName, key = 'outbox') {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    async load() { if (typeof indexedDB === 'undefined') return null; const db = await open();
      return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(key);
        q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); },
    async save(v) { if (typeof indexedDB === 'undefined') return; const db = await open();
      return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite');
        t.objectStore('kv').put(v, key); t.oncomplete = res; t.onerror = () => rej(t.error); }); } };
}

// --- Adapters ---
/** @implements {SyncAdapter} */
export class LocalOnlyAdapter {
  constructor() { this.name = 'local-only'; this.enabled = false; }
  async push() { return { acked: [], note: 'local-only: nothing sent' }; }
  async pull() { return []; }
  status() { return { mode: 'local-only', online: false, label: 'Offline · local-only' }; }
}
// Supabase PostgREST stub: disabled until Mark creates a project and supplies
// {url, anonKey, table, accessToken?}. Anon key + RLS only; never service-role.
/** @implements {SyncAdapter} */
export class SupabaseAdapter {
  /** @type {string} */ name;
  /** @type {string|null} */ url;
  /** @type {string|null} */ anonKey;
  /** @type {string|null} */ table;
  /** @type {string|null} */ accessToken;
  /** @type {any} */ fetchImpl;
  /** @type {boolean} */ enabled;
  /** @param {{url?: string|null, anonKey?: string|null,
   *    table?: string|null, accessToken?: string|null,
   *    fetchImpl?: any}} [opts] */
  constructor({ url = null, anonKey = null, table = null, accessToken = null, fetchImpl = globalThis.fetch } = {}) {
    Object.assign(this, { name: 'supabase', url, anonKey, table, accessToken, fetchImpl });
    this.enabled = !!(url && anonKey && table);
  }
  headers() { return { apikey: this.anonKey, Authorization: `Bearer ${this.accessToken || this.anonKey}`,
    'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }; }
  /** @param {SyncRecord[]} records
   *  @returns {Promise<{acked: string[], note?: string}>} */
  async push(records) {
    if (!this.enabled) return { acked: [], note: 'supabase not configured' };
    const res = await this.fetchImpl(`${this.url}/rest/v1/${this.table}`,
      { method: 'POST', headers: this.headers(), body: JSON.stringify(records) });
    if (!res.ok) throw new Error(`supabase push ${res.status}`);
    return { acked: records.map(r => r.id) };
  }
  /** @param {string|null} [sinceIso] @returns {Promise<SyncRecord[]>} */
  async pull(sinceIso = null) {
    if (!this.enabled) return [];
    const q = sinceIso ? `?updated_at=gt.${encodeURIComponent(sinceIso)}` : '';
    const res = await this.fetchImpl(`${this.url}/rest/v1/${this.table}${q}`, { headers: this.headers() });
    if (!res.ok) throw new Error(`supabase pull ${res.status}`);
    return res.json();
  }
  /** @returns {SyncStatus} */
  status() { return this.enabled
    ? { mode: 'supabase', online: true, label: 'Cloud sync (Supabase)' }
    : { mode: 'local-only', online: false, label: 'Offline · local-only (cloud not configured)' }; }
}

// --- Engine: enqueue locally, sync when an adapter is enabled + online ---
export class SyncEngine {
  /** @type {SyncAdapter} */ adapter;
  /** @type {Outbox} */ outbox;
  /** @type {string} */ deviceId;
  /** @type {string|null} */ lastSyncAt;
  /** @param {{adapter?: SyncAdapter, outbox?: Outbox,
   *    deviceId?: string, lastSyncAt?: string|null}} [opts] */
  constructor({ adapter = new LocalOnlyAdapter(), outbox = new Outbox(), deviceId = getDeviceId(), lastSyncAt = null } = {}) {
    Object.assign(this, { adapter, outbox, deviceId, lastSyncAt });
  }
  async init() { await this.outbox.load(); return this.status(); }
  /** @param {Record<string, any>} record
   *  @param {string|null} [collection] @returns {Promise<SyncEnvelope>} */
  async recordChange(record, collection = null) {
    const env = envelope(touch(record, { deviceId: this.deviceId }), { deviceId: this.deviceId, collection });
    await this.outbox.enqueue(env); return env;
  }
  /** @param {Record<string, any>} record
   *  @param {string|null} [collection] @returns {Promise<SyncEnvelope>} */
  async recordDelete(record, collection = null) {
    const env = envelope(tombstone(record, { deviceId: this.deviceId }), { deviceId: this.deviceId, collection });
    await this.outbox.enqueue(env); return env;
  }
  /** @returns {SyncStatus} */
  status() { const s = this.adapter.status();
    return { ...s, pending: this.outbox.pending, lastSyncAt: this.lastSyncAt,
      label: `${s.label} · ${this.outbox.pending} pending` }; }
  // Push outbox, pull remote, return merged records for caller to apply.
  /** @param {SyncRecord[]} [localRecords]
   *  @returns {Promise<{pushed: number, merged: SyncRecord[],
   *    status: SyncStatus}>} */
  async syncNow(localRecords = []) {
    if (!this.adapter.enabled) return { pushed: 0, merged: localRecords, status: this.status() };
    const { acked } = await this.adapter.push(this.outbox.items);
    await this.outbox.ack(acked);
    const remote = await this.adapter.pull(this.lastSyncAt);
    this.lastSyncAt = new Date().toISOString();
    return { pushed: acked.length, merged: mergeRecords(localRecords, remote), status: this.status() };
  }
  exportState() { return { deviceId: this.deviceId, lastSyncAt: this.lastSyncAt, outbox: this.outbox.serialize() }; }
  /** @param {any} state @returns {Promise<void>} */
  async importState(state) { if (!state) return;
    this.lastSyncAt = state.lastSyncAt || null; await this.outbox.restore(state.outbox); }
}
// Bundle helpers: export/import includes tombstones + outbox state.
/** @type {(collections: SyncCollections,
 *    engine?: SyncEngine|null) => SyncBundle} */
export const makeSyncBundle = (collections, engine) => ({ syncVersion: 1,
  exportedAt: new Date().toISOString(), collections, sync: engine ? engine.exportState() : null });
/** @param {string|any} data
 *  @returns {{collections: SyncCollections, sync: any}} */
export function parseSyncBundle(data) { const d = typeof data === 'string' ? JSON.parse(data) : data;
  return { collections: d?.collections || {}, sync: d?.sync || null }; }
