// @ts-check
/**
 * @typedef {Record<string, any> & {id: string, timestamp?: string,
 *   datetimeLabel?: string, location?: string, context?: string,
 *   contextCategory?: string, spo2?: number|null, pi?: number|null,
 *   hr?: number|null, altitudeFt?: number|null, altitudeM?: number|null,
 *   sleepFt?: number|null, maxFt?: number|null, symptoms?: string,
 *   sleepAmount?: string, sleepScore?: number|null, sleepQuality?: string,
 *   overnightHrvMs?: number|null, overnightRestingHrBpm?: number|null,
 *   timeToGoodSignal?: string, notes?: string, createdAt?: string,
 *   updatedAt?: string}} Spo2Entry
 * @typedef {{kind: string, all: () => Promise<any[]>,
 *   put: (record: any) => Promise<any>, remove: (id: string) => Promise<void>,
 *   clear: () => Promise<void>}} CollectionStore
 * @typedef {Record<string, CollectionStore>} AppStore
 */
// IndexedDB wrapper with in-memory fallback (tests / no-IDB browsers). Offline-first:
// all data lives on-device; sync-when-online is a later layer (see README).
export const ENTRY_FIELDS = ['id','timestamp','datetimeLabel','location','context','contextCategory',
 'spo2','pi','hr','altitudeFt','altitudeM','sleepFt','maxFt','symptoms','sleepAmount','sleepScore',
 'sleepQuality','overnightHrvMs','overnightRestingHrBpm','timeToGoodSignal','notes','createdAt','updatedAt'];
/** @returns {CollectionStore} */
export function memoryStore() {
  const map = new Map();
  return { kind: 'memory',
    async all() { return [...map.values()].sort((a,b)=>String(a.timestamp||a.datetimeLabel).localeCompare(String(b.timestamp||b.datetimeLabel))); },
    async put(e) { map.set(e.id, structuredClone(e)); return e; },
    async remove(id) { map.delete(id); },
    async clear() { map.clear(); } };
}
/** @param {string} [dbName] @param {string} [storeName]
 *  @returns {CollectionStore} */
export function indexedDbStore(dbName = 'altitude-app', storeName = 'entries') {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(storeName, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => { const db = await open();
    return new Promise((res, rej) => { const t = db.transaction(storeName, mode);
      const req = fn(t.objectStore(storeName));
      t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error); }); };
  return { kind: 'indexeddb',
    async all() { const v = await tx('readonly', s => s.getAll());
      return (v||[]).sort((a,b)=>String(a.timestamp||a.datetimeLabel).localeCompare(String(b.timestamp||b.datetimeLabel))); },
    async put(e) { await tx('readwrite', s => s.put(e)); return e; },
    async remove(id) { await tx('readwrite', s => s.delete(id)); },
    async clear() { await tx('readwrite', s => s.clear()); } };
}
/** @returns {CollectionStore} */
export function createStore() {
  return (typeof indexedDB !== 'undefined') ? indexedDbStore() : memoryStore();
}
/** @type {() => string} */
export const newId = () => (globalThis.crypto?.randomUUID?.() ??
  'e-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9));
// --- CSV (RFC4180-ish) ---
const esc = v => { const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"','""') + '"' : s; };
/** @param {Record<string, any>[]} rows @param {string[]} fields
 *  @returns {string} */
export function toCsv(rows, fields) {
  return [fields.join(','), ...rows.map(e => fields.map(f => esc(e[f])).join(','))].join('\n') + '\n';
}
/** @param {Spo2Entry[]} entries @returns {string} */
export function entriesToCsv(entries) { return toCsv(entries, ENTRY_FIELDS); }
/** @param {string} text @returns {Record<string, string>[]} */
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i+1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/,'')); rows.push(row); row = []; cur = ''; }
    else cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.some(c => c !== ''));
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}
/** @param {Record<string, any>} raw @returns {Spo2Entry} */
export function normalizeEntry(raw) {
  const num = v => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  // Garmin/smartwatch aliases (CSV exports vary): HRV ms + resting HR bpm.
  raw = { ...raw,
    overnightHrvMs: raw.overnightHrvMs ?? raw.hrvMs ?? raw.hrv ?? raw.HRV
      ?? raw['HRV (ms)'] ?? raw['Overnight HRV'],
    overnightRestingHrBpm: raw.overnightRestingHrBpm ?? raw.restingHrBpm
      ?? raw.restingHr ?? raw.restingHeartRate ?? raw['Resting HR']
      ?? raw['Resting Heart Rate'] ?? raw['Overnight Resting HR'] };
  const e = { ...raw, id: raw.id || newId(),
    spo2: num(raw.spo2), pi: num(raw.pi), hr: num(raw.hr),
    altitudeFt: num(raw.altitudeFt), altitudeM: num(raw.altitudeM),
    sleepFt: num(raw.sleepFt), maxFt: num(raw.maxFt), sleepScore: num(raw.sleepScore),
    overnightHrvMs: num(raw.overnightHrvMs),
    overnightRestingHrBpm: num(raw.overnightRestingHrBpm) };
  if (e.altitudeFt == null && e.altitudeM != null) e.altitudeFt = Math.round(e.altitudeM / 0.3048);
  if (e.altitudeM == null && e.altitudeFt != null) e.altitudeM = Math.round(e.altitudeFt * 0.3048);
  return e;
}

// --- Multi-collection store, DB v3 ---
// v2 added trips/days/activities; v3 adds checkins + settings (prompt times).
// Upgrading keeps existing stores and adds the missing ones.
export const COLLECTIONS = ['entries', 'trips', 'days', 'activities', 'checkins', 'settings'];
function idbCollection(dbName, storeName) {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(dbName, 3);
    r.onupgradeneeded = () => { for (const c of COLLECTIONS)
      if (!r.result.objectStoreNames.contains(c)) r.result.createObjectStore(c, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => { const db = await open();
    return new Promise((res, rej) => { const t = db.transaction(storeName, mode);
      const req = fn(t.objectStore(storeName));
      t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error); }); };
  const sortKey = e => `${e.date || e.timestamp || e.datetimeLabel || e.name || e.id} ${e.timestamp || ''}`;
  return { kind: 'indexeddb',
    async all() { const v = await tx('readonly', s => s.getAll());
      return (v || []).sort((a, b) => sortKey(a).localeCompare(sortKey(b))); },
    async put(e) { await tx('readwrite', s => s.put(e)); return e; },
    async remove(id) { await tx('readwrite', s => s.delete(id)); },
    async clear() { await tx('readwrite', s => s.clear()); } };
}
/** @param {string} [dbName] @returns {AppStore} */
export function createAppStore(dbName = 'altitude-app') {
  const make = name => (typeof indexedDB !== 'undefined')
    ? idbCollection(dbName, name) : memoryStore();
  return Object.fromEntries(COLLECTIONS.map(c => [c, make(c)]));
}
