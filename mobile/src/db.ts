// Offline-first storage: expo-sqlite, everything on-device, no network.
// Tables: kv (settings), checkins, spo2, track_points, days (planned seed +
// actuals derived from the phone track or edited by hand).
import * as SQLite from 'expo-sqlite';
import {
  isSnapshotSource, mergeCheckinSave, normalizeCheckin, normalizeSnapshotRecord,
  type Checkin, type SnapshotRecord,
} from './core/checkins.ts';
import { checkinSleepAltitude, summarizeDay, type TrackPoint } from './core/track.ts';
import {
  applyActivityToDay, exportBundle, normalizeTripTitle, TRIP_TITLE_KEY,
  type TripDay,
} from './core/trips.ts';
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
      CREATE TABLE IF NOT EXISTS snapshots (
        id TEXT PRIMARY KEY, date TEXT, context TEXT, kind TEXT,
        timestamp TEXT, altitudeFt REAL, source TEXT, gpsAltM REAL,
        baroAltM REAL, pressureHpa REAL, altAccuracyM REAL, note TEXT,
        createdAt TEXT);
      CREATE INDEX IF NOT EXISTS idx_snapshots_date ON snapshots(date, timestamp);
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
    // Migrations for installs from before check-in altitude snapshots.
    const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(checkins)');
    const have = new Set(cols.map(c => c.name));
    for (const [col, type] of [['altitudeSource', 'TEXT'], ['gpsAltM', 'REAL'],
      ['baroAltM', 'REAL'], ['pressureHpa', 'REAL'], ['altAccuracyM', 'REAL'],
      ['snapshotTimestamp', 'TEXT'], ['checkinTimestamp', 'TEXT'],
      ['overnightHrvMs', 'REAL'], ['overnightRestingHrBpm', 'REAL']] as const) {
      if (!have.has(col)) await db.execAsync(`ALTER TABLE checkins ADD COLUMN ${col} ${type}`);
    }
    // Seed planned South America days once (INSERT OR IGNORE keeps edits).
    for (const d of SEED_PLANNED_DAYS) {
      await db.runAsync(
        `INSERT OR IGNORE INTO days (id,tripId,kind,date,label,activity,sleepFt,maxFt,source,notes)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        d.id, d.tripId, d.kind, d.date, d.label, d.activity ?? '',
        d.sleepFt, d.maxFt, 'workbook-seed', '');
    }
    // SF final-day seed fix: cabin 0/8000 -> home 50/50 (stale seed only).
    await db.runAsync(
      `UPDATE days SET sleepFt=50, maxFt=50,
         notes='Home ~50 ft; flight cabin altitude excluded.'
       WHERE id='sa2026-planned-2027-01-24' AND sleepFt=0 AND maxFt=8000`);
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
export async function getCheckin(
  date: string | null, context: string,
): Promise<Checkin | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<any>(
    'SELECT * FROM checkins WHERE date = ? AND context = ?', date, context);
  return row ? normalizeCheckin({ ...row, answers: JSON.parse(row.answers || '{}') }) : null;
}
/** Save a check-in and/or snapshot half-row, merging with whatever is
 *  already stored for that date+context (see mergeCheckinSave): neither
 *  the automatic snapshot nor the optional check-in overwrites the other. */
export async function saveCheckin(c: Checkin): Promise<Checkin> {
  const db = await getDb();
  const existing = await getCheckin(c.date, c.context);
  const row = mergeCheckinSave(existing, { ...c });
  await db.runAsync(
    `INSERT OR REPLACE INTO checkins
       (id,date,context,timestamp,snapshotTimestamp,checkinTimestamp,answers,
        composite,altitudeFt,altitudeSource,gpsAltM,baroAltM,pressureHpa,
        altAccuracyM,overnightHrvMs,overnightRestingHrBpm,note,createdAt,updatedAt)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    row.id, row.date, row.context, row.timestamp, row.snapshotTimestamp,
    row.checkinTimestamp, JSON.stringify(row.answers), row.composite,
    row.altitudeFt, row.altitudeSource, row.gpsAltM, row.baroAltM,
    row.pressureHpa, row.altAccuracyM, row.overnightHrvMs,
    row.overnightRestingHrBpm, row.note, row.createdAt, row.updatedAt);
  return row;
}
export async function listCheckins(limit = 500): Promise<Checkin[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM checkins ORDER BY date DESC, context LIMIT ?', limit);
  return rows.map(r => normalizeCheckin({ ...r, answers: JSON.parse(r.answers || '{}') }));
}

// --- altitude snapshots (multiple per day; highest = day-max candidate) ---
/** Store one timestamped snapshot. Also links it onto the date+context
 *  check-in row (creating an answers-empty placeholder if needed) so sleep
 *  altitude and due status see it; merging preserves any check-in answers
 *  and the context's first snapshot. Later snapshots still count via this
 *  table. Returns the snapshot and the merged check-in row. */
export async function saveSnapshot(
  raw: Partial<SnapshotRecord> & { timestamp: string },
): Promise<{ snapshot: SnapshotRecord; checkin: Checkin }> {
  const db = await getDb();
  const snapshot = normalizeSnapshotRecord(raw);
  await db.runAsync(
    `INSERT OR REPLACE INTO snapshots
       (id,date,context,kind,timestamp,altitudeFt,source,gpsAltM,baroAltM,
        pressureHpa,altAccuracyM,note,createdAt)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    snapshot.id, snapshot.date, snapshot.context, snapshot.kind,
    snapshot.timestamp, snapshot.altitudeFt, snapshot.source, snapshot.gpsAltM,
    snapshot.baroAltM, snapshot.pressureHpa, snapshot.altAccuracyM,
    snapshot.note, snapshot.createdAt);
  const checkin = await saveCheckin(normalizeCheckin({
    date: snapshot.date, context: snapshot.context, answers: {},
    timestamp: snapshot.timestamp, snapshotTimestamp: snapshot.timestamp,
    altitudeFt: snapshot.altitudeFt, altitudeSource: snapshot.source,
    gpsAltM: snapshot.gpsAltM, baroAltM: snapshot.baroAltM,
    pressureHpa: snapshot.pressureHpa, altAccuracyM: snapshot.altAccuracyM,
    note: snapshot.note,
  }));
  return { snapshot, checkin };
}
export async function listSnapshots(limit = 5000): Promise<SnapshotRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM snapshots ORDER BY timestamp DESC LIMIT ?', limit);
  return rows.map(r => normalizeSnapshotRecord(r));
}
export async function listSnapshotsForDate(date: string): Promise<SnapshotRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM snapshots WHERE date = ? ORDER BY timestamp', date);
  return rows.map(r => normalizeSnapshotRecord(r));
}
export async function snapshotCount(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM snapshots');
  return row?.n ?? 0;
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
/** Trip Builder: persist an edited/added planned day (sleep/max/label).
 *  Seed uses INSERT OR IGNORE, so Builder edits survive relaunch. Callers
 *  validate + check date conflicts first (core/trips buildPlannedDay). */
export async function savePlannedDay(day: TripDay): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO days (id,tripId,kind,date,label,activity,sleepFt,maxFt,source,notes)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    day.id, day.tripId ?? SEED_TRIP.id, 'planned', day.date, day.label,
    day.activity ?? '', day.sleepFt, day.maxFt, day.source || 'builder',
    day.notes ?? '');
}
/** Evening check-in sets that date's sleep altitude; next-morning check-in
 *  confirms the previous night's. Writes/updates the actual day's sleepFt
 *  from the snapshot, preserving any recorded max. No-op without a
 *  snapshot. Returns the date whose sleep was set, or null. */
export async function applyCheckinSleepAltitude(c: Checkin): Promise<string | null> {
  if (c.altitudeFt == null || !c.date || !isSnapshotSource(c.altitudeSource)) return null;
  if (c.context !== 'evening' && c.context !== 'morning') return null;
  const date = c.context === 'evening' ? c.date
    : (() => { const d = new Date(`${c.date}T12:00:00`);
        d.setDate(d.getDate() - 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  // Evening sets, morning confirms: a morning snapshot fills the night
  // only when no evening snapshot set it (same camp either way, within
  // GPS/baro error) — matching checkinSleepAltitude's preference.
  if (c.context === 'morning') {
    const evening = checkinSleepAltitude(await listCheckins(5000), date);
    if (evening?.sleepMethod === 'evening-checkin') return date;
  }
  const existing = (await listDays('actual')).find(d => d.date === date) ?? null;
  const planned = (await listDays('planned')).find(d => d.date === date) ?? null;
  await saveActualDay({
    ...(existing ?? { id: `phone-actual-${date}`, tripId: SEED_TRIP.id,
      kind: 'actual', date, label: planned?.label || '', activity: '',
      maxFt: null, exertion: 1, hours: 8, notes: '' } as TripDay),
    sleepFt: Math.round(c.altitudeFt),
    source: existing?.source || 'check-in',
    notes: [existing?.notes,
      `Sleep altitude from ${c.context} check-in snapshot (${c.altitudeSource}).`]
      .filter(Boolean).join(' · '),
  });
  return date;
}
/** Derive a date's actual day: max from the smoothed activity track, sleep
 *  from the check-in snapshot (night-window/end-of-day only as fallback).
 *  Returns the summary, or null when neither points nor snapshot exist. */
export async function deriveActualDayFromTrack(date: string) {
  const dayStart = new Date(`${date}T00:00:00`).getTime();
  const [points, checkins, snapshots] = await Promise.all([
    listTrackPoints(dayStart - 864e5), // include night spill for fallback
    listCheckins(5000), listSnapshots(5000),
  ]);
  const summary = summarizeDay(points, date, { checkins, snapshots });
  if (summary.maxFt == null && summary.sleepFt == null) return null;
  const existing = (await listDays('actual')).find(d => d.date === date) ?? null;
  const planned = (await listDays('planned')).find(d => d.date === date) ?? null;
  const day = applyActivityToDay(existing, {
    maxFt: summary.maxFt,
    // Check-in snapshot sleep wins; track fallback only fills a blank.
    sleepFt: summary.sleepMethod?.endsWith('checkin')
      ? summary.sleepFt : (existing?.sleepFt ?? summary.sleepFt),
    date, source: 'phone',
    name: `${summary.points} pts, sleep via ${summary.sleepMethod}, gain ${summary.gainM} m`,
    durationMin: summary.durationMin,
  });
  await saveActualDay({ ...day, id: existing?.id ?? `phone-actual-${date}`,
    tripId: SEED_TRIP.id, label: existing?.label || planned?.label || '' });
  return summary;
}

// --- export (PWA-compatible v3 bundle + trackPoints) ---
export async function buildExportBundle(): Promise<string> {
  const [checkins, snapshots, entries, days, trackPoints] = await Promise.all([
    listCheckins(5000), listSnapshots(5000), listSpo2(5000), listDays(),
    listTrackPoints(0, 100000),
  ]);
  return JSON.stringify(exportBundle({
    entries, checkins, snapshots, days, trackPoints,
    trips: [{ ...SEED_TRIP,
      name: normalizeTripTitle(await getSetting(TRIP_TITLE_KEY), SEED_TRIP.name),
      source: 'mobile seed (workbook Itinerary)', notes: '' }],
    promptTimes: JSON.parse((await getSetting('promptTimes')) || 'null'),
  }), null, 1);
}
