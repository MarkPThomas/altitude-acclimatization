// Offline-first storage: expo-sqlite, everything on-device, no network.
// Tables: kv (settings), checkins, spo2, track_points, days (planned seed +
// actuals derived from the phone track or edited by hand).
import * as SQLite from 'expo-sqlite';
import { normalizeCheckin, type Checkin } from './core/checkins.ts';
import { summarizeDay, type TrackPoint } from './core/track.ts';
import { applyActivityToDay, exportBundle, type TripDay } from './core/trips.ts';
import { newId } from './core/util.ts';
import { SEED_PLANNED_DAYS, SEED_TRIP } from './seedPlanned.ts';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) dbPromise = (async () => {
    const db = await SQLite.openDatabaseAsync('altitude.db');
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS checkins (
        id TEXT PRIMARY KEY, date TEXT, context TEXT, timestamp TEXT,
        answers TEXT, composite REAL, altitudeFt REAL, note TEXT,
        createdAt TEXT, updatedAt TEXT, UNIQUE(date, context));
      CREATE TABLE IF NOT EXISTS spo2 (
        id TEXT PRIMARY KEY, timestamp TEXT, spo2 REAL, pi REAL, hr REAL,
        context TEXT, altitudeFt REAL, note TEXT);
      CREATE TABLE IF NOT EXISTS track_points (
        id TEXT PRIMARY KEY, ts INTEGER, lat REAL, lon REAL,
        gpsAltM REAL, altAccuracyM REAL, accuracyM REAL,
        pressureHpa REAL, baroAltM REAL, source TEXT);
      CREATE INDEX IF NOT EXISTS idx_track_ts ON track_points(ts);
      CREATE TABLE IF NOT EXISTS days (
        id TEXT PRIMARY KEY, tripId TEXT, kind TEXT, date TEXT, label TEXT,
        activity TEXT, sleepFt REAL, maxFt REAL, source TEXT, notes TEXT,
        UNIQUE(tripId, kind, date));
    `);
    // Seed planned South America days once (INSERT OR IGNORE keeps edits).
    for (const d of SEED_PLANNED_DAYS) {
      await db.runAsync(
        `INSERT OR IGNORE INTO days (id,tripId,kind,date,label,activity,sleepFt,maxFt,source,notes)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        d.id, d.tripId, d.kind, d.date, d.label, d.activity ?? '',
        d.sleepFt, d.maxFt, 'workbook-seed', '');
    }
    return db;
  })();
  return dbPromise;
}

// --- settings (kv) ---
export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM kv WHERE key = ?', key);
  return row?.value ?? null;
}
export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT OR REPLACE INTO kv (key,value) VALUES (?,?)', key, value);
}

// --- check-ins (one per date+context; re-saving updates in place) ---
export async function saveCheckin(c: Checkin): Promise<Checkin> {
  const db = await getDb();
  const existing = await db.getFirstAsync<{ id: string; createdAt: string }>(
    'SELECT id, createdAt FROM checkins WHERE date = ? AND context = ?', c.date, c.context);
  const row = normalizeCheckin({ ...c, id: existing?.id ?? c.id,
    createdAt: existing?.createdAt ?? c.createdAt, updatedAt: new Date().toISOString() });
  await db.runAsync(
    `INSERT OR REPLACE INTO checkins
       (id,date,context,timestamp,answers,composite,altitudeFt,note,createdAt,updatedAt)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    row.id, row.date, row.context, row.timestamp, JSON.stringify(row.answers),
    row.composite, row.altitudeFt, row.note, row.createdAt, row.updatedAt);
  return row;
}
export async function listCheckins(limit = 500): Promise<Checkin[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM checkins ORDER BY date DESC, context LIMIT ?', limit);
  return rows.map(r => normalizeCheckin({ ...r, answers: JSON.parse(r.answers || '{}') }));
}

// --- SpO2 / PI / HR manual log ---
export interface Spo2Entry {
  id: string; timestamp: string; spo2: number | null; pi: number | null;
  hr: number | null; context: string; altitudeFt: number | null; note: string;
}
export async function saveSpo2(e: Omit<Spo2Entry, 'id'>): Promise<Spo2Entry> {
  const db = await getDb();
  const row: Spo2Entry = { ...e, id: newId() };
  await db.runAsync(
    'INSERT INTO spo2 (id,timestamp,spo2,pi,hr,context,altitudeFt,note) VALUES (?,?,?,?,?,?,?,?)',
    row.id, row.timestamp, row.spo2, row.pi, row.hr, row.context, row.altitudeFt, row.note);
  return row;
}
export async function listSpo2(limit = 500): Promise<Spo2Entry[]> {
  const db = await getDb();
  return db.getAllAsync<Spo2Entry>(
    'SELECT * FROM spo2 ORDER BY timestamp DESC LIMIT ?', limit);
}

// --- track points ---
export async function insertTrackPoint(p: TrackPoint): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR IGNORE INTO track_points
       (id,ts,lat,lon,gpsAltM,altAccuracyM,accuracyM,pressureHpa,baroAltM,source)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    p.id ?? newId(), p.ts, p.lat, p.lon, p.gpsAltM, p.altAccuracyM,
    p.accuracyM, p.pressureHpa, p.baroAltM, p.source);
}
export async function listTrackPoints(sinceTs = 0, limit = 20000): Promise<TrackPoint[]> {
  const db = await getDb();
  return db.getAllAsync<TrackPoint>(
    'SELECT * FROM track_points WHERE ts >= ? ORDER BY ts LIMIT ?', sinceTs, limit);
}
export async function latestTrackPoint(): Promise<TrackPoint | null> {
  const db = await getDb();
  return db.getFirstAsync<TrackPoint>(
    'SELECT * FROM track_points ORDER BY ts DESC LIMIT 1');
}
export async function trackPointCount(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM track_points');
  return row?.n ?? 0;
}

// --- trip days ---
export async function listDays(kind?: string): Promise<TripDay[]> {
  const db = await getDb();
  const rows = kind
    ? await db.getAllAsync<any>('SELECT * FROM days WHERE kind = ? ORDER BY date', kind)
    : await db.getAllAsync<any>('SELECT * FROM days ORDER BY date, kind');
  return rows.map(r => ({ ...r, exertion: 1, hours: 8 }));
}
export async function saveActualDay(day: TripDay): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO days (id,tripId,kind,date,label,activity,sleepFt,maxFt,source,notes)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    day.id, day.tripId ?? SEED_TRIP.id, 'actual', day.date, day.label,
    day.activity ?? '', day.sleepFt, day.maxFt, day.source, day.notes ?? '');
}
/** Derive today's (or a given date's) actual day from recorded track points
 *  and upsert it: max from the smoothed track, sleep from the night window
 *  or end-of-day. Returns the summary, or null when no points that day. */
export async function deriveActualDayFromTrack(date: string) {
  const dayStart = new Date(`${date}T00:00:00`).getTime();
  const points = await listTrackPoints(dayStart - 864e5); // include night spill
  const summary = summarizeDay(points, date);
  if (!summary.points || summary.maxFt == null) return null;
  const existing = (await listDays('actual')).find(d => d.date === date) ?? null;
  const planned = (await listDays('planned')).find(d => d.date === date) ?? null;
  const day = applyActivityToDay(existing, {
    maxFt: summary.maxFt, sleepFt: summary.sleepFt, date, source: 'phone',
    name: `${summary.points} pts, sleep via ${summary.sleepMethod}, gain ${summary.gainM} m`,
    durationMin: summary.durationMin,
  });
  await saveActualDay({ ...day, id: existing?.id ?? `phone-actual-${date}`,
    tripId: SEED_TRIP.id, label: existing?.label || planned?.label || '' });
  return summary;
}

// --- export (PWA-compatible v3 bundle + trackPoints) ---
export async function buildExportBundle(): Promise<string> {
  const [checkins, entries, days, trackPoints] = await Promise.all([
    listCheckins(5000), listSpo2(5000), listDays(), listTrackPoints(0, 100000),
  ]);
  return JSON.stringify(exportBundle({
    entries, checkins, days, trackPoints,
    trips: [{ ...SEED_TRIP, source: 'mobile seed (workbook Itinerary)', notes: '' }],
    promptTimes: JSON.parse((await getSetting('promptTimes')) || 'null'),
  }), null, 1);
}
