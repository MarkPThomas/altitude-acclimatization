// Prompted feeling check-ins (morning / midday / evening) — TypeScript port
// of ../../checkins.js. Pure functions; storage in ../db.ts, UI in screens.
//
// Scale direction is CONSISTENT: 1 = none / best, 5 = worst / most.
// Composite = mean of answered items EXCEPT exertion (a load/covariate, not
// a symptom): 1.0 = feeling fine, 5.0 = worst on everything answered.
// Join keys: `date` ('YYYY-MM-DD', local) + `context` join to SpO2 entries
// and to trip days / model rows (date).
import { newId, toCsv } from './util.ts';

export type CheckinContext = 'morning' | 'midday' | 'evening';
export const CONTEXTS: CheckinContext[] = ['morning', 'midday', 'evening'];
export const DEFAULT_PROMPT_TIMES: Record<CheckinContext, string> =
  { morning: '07:30', midday: '13:00', evening: '21:00' };

export interface CheckinItem {
  key: string; label: string; scale: string[];
  contexts?: CheckinContext[]; inComposite?: boolean;
}
// scale[i] describes value i+1. `contexts` omitted = asked every check-in.
export const CHECKIN_ITEMS: CheckinItem[] = [
  { key: 'headache', label: 'Headache',
    scale: ['none', 'mild', 'moderate', 'bad', 'severe'] },
  { key: 'nausea', label: 'Nausea / appetite',
    scale: ['none, appetite good', 'slight / appetite a bit off',
            'nauseous or poor appetite', 'very nauseous, hard to eat',
            'vomiting / cannot eat'] },
  { key: 'dizziness', label: 'Dizziness',
    scale: ['none', 'slight lightheadedness', 'dizzy standing / moving',
            'dizzy at rest', 'cannot stand steady'] },
  { key: 'fatigue', label: 'Fatigue',
    scale: ['fresh', 'a bit tired', 'tired', 'very tired', 'exhausted'] },
  { key: 'sleepQuality', label: 'Sleep quality', contexts: ['morning'],
    scale: ['slept great', 'slept well', 'restless / okay',
            'poor, little sleep', 'barely slept'] },
  { key: 'breathlessness', label: 'Breathlessness at rest',
    scale: ['normal', 'slight', 'noticeable at rest',
            'hard to catch breath', 'gasping at rest'] },
  { key: 'cough', label: 'Cough',
    scale: ['none', 'occasional', 'frequent', 'persistent', 'constant'] },
  { key: 'mood', label: 'Mood / overall',
    scale: ['great', 'good', 'okay', 'low / rough', 'awful'] },
  { key: 'exertion', label: 'Exertion today', contexts: ['evening'],
    inComposite: false,
    scale: ['rest / easy', 'light', 'moderate', 'hard', 'maximal / all-out'] },
];
export const itemsForContext = (context: CheckinContext): CheckinItem[] =>
  CHECKIN_ITEMS.filter(i => !i.contexts || i.contexts.includes(context));

export type Answers = Record<string, number>;
const validAnswer = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};
/** Keep only this context's items with integer 1–5 answers; drop the rest. */
export function cleanAnswers(answers: Record<string, unknown> = {}, context: CheckinContext): Answers {
  const out: Answers = {};
  for (const item of itemsForContext(context)) {
    const v = validAnswer(answers[item.key]);
    if (v != null) out[item.key] = v;
  }
  return out;
}
export interface CheckinScore {
  composite: number | null; composite100: number | null; worst: number | null;
  answered: number; total: number; complete: boolean;
}
/** Composite over answered symptom items (exertion excluded). Null if none. */
export function scoreCheckin(answers: Record<string, unknown> = {}, context: CheckinContext): CheckinScore {
  const clean = cleanAnswers(answers, context);
  const scored = itemsForContext(context).filter(i => i.inComposite !== false);
  const vals = scored.map(i => clean[i.key]).filter((v): v is number => v != null);
  const composite = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  return { composite,
    composite100: composite == null ? null : Math.round((composite - 1) / 4 * 100),
    worst: vals.length ? Math.max(...vals) : null,
    answered: Object.keys(clean).length, total: itemsForContext(context).length,
    complete: Object.keys(clean).length === itemsForContext(context).length };
}
export interface Checkin extends CheckinScore {
  id: string; date: string | null; context: CheckinContext; timestamp: string;
  // Kept distinct on purpose: the altitude snapshot is automatic and is
  // what matters; the feeling check-in is optional and may happen later
  // (notification tap) or never. `timestamp` mirrors check-in time when
  // answered, else snapshot time, for older consumers.
  snapshotTimestamp: string | null; checkinTimestamp: string | null;
  answers: Answers; altitudeFt: number | null; altitudeSource: string;
  // Foreground altitude snapshot taken at check-in (seconds, no recording):
  gpsAltM: number | null; baroAltM: number | null; pressureHpa: number | null;
  altAccuracyM: number | null;
  tripId: string | null; note: string;
  overnightHrvMs: number | null; overnightRestingHrBpm: number | null; createdAt: string; updatedAt: string;
}
export function normalizeCheckin(raw: Record<string, any> = {}): Checkin {
  const context: CheckinContext = CONTEXTS.includes(raw.context) ? raw.context : 'morning';
  // CSV rows carry answers flat; bundle/UI rows nest them under `answers`.
  const answers = cleanAnswers(raw.answers || raw, context);
  const score = scoreCheckin(answers, context);
  const num = (v: unknown) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  const now = new Date().toISOString();
  const snapshotTimestamp = raw.snapshotTimestamp
    || (isSnapshotSource(raw.altitudeSource) ? (raw.timestamp || now) : null);
  const checkinTimestamp = raw.checkinTimestamp
    || (score.answered > 0 ? (raw.timestamp || now) : null);
  return { id: raw.id || newId(),
    date: raw.date || String(raw.timestamp || '').slice(0, 10) || null,
    context, timestamp: raw.timestamp || checkinTimestamp || snapshotTimestamp || now,
    snapshotTimestamp, checkinTimestamp, answers, ...score,
    altitudeFt: num(raw.altitudeFt), altitudeSource: raw.altitudeSource || '',
    gpsAltM: num(raw.gpsAltM), baroAltM: num(raw.baroAltM),
    pressureHpa: num(raw.pressureHpa), altAccuracyM: num(raw.altAccuracyM),
    tripId: raw.tripId || null, note: raw.note || '',
    overnightHrvMs: num(raw.overnightHrvMs ?? raw.hrvMs ?? raw.hrv ?? raw.HRV),
    overnightRestingHrBpm: num(raw.overnightRestingHrBpm ?? raw.restingHrBpm
      ?? raw.restingHr ?? raw.restingHeartRate),
    createdAt: raw.createdAt || now, updatedAt: raw.updatedAt || now };
}

// --- Prompt schedule / due logic (local time) ---
export const localDateStr = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const timeToMin = (t: unknown): number | null => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export function normalizePromptTimes(
  raw: Partial<Record<CheckinContext, string>> = {},
): Record<CheckinContext, string> {
  return Object.fromEntries(CONTEXTS.map(c =>
    [c, timeToMin(raw[c]) != null ? raw[c] : DEFAULT_PROMPT_TIMES[c]])) as Record<CheckinContext, string>;
}
export type DueStatus = 'done' | 'upcoming' | 'due' | 'missed';
export interface DueRow {
  context: CheckinContext; date: string; promptTime: string; status: DueStatus;
  checkinDone: boolean; snapshotCaptured: boolean;
}
/** Status of today's three check-ins at `now` (see PWA checkins.js). */
export function dueCheckins(
  { now = new Date(), checkins = [], snapshots = [], promptTimes }:
  { now?: Date;
    checkins?: { date?: string | null; context?: string; answered?: number;
                 altitudeSource?: string }[];
    snapshots?: { date?: string | null; context?: string; altitudeFt?: number | null }[];
    promptTimes?: Partial<Record<CheckinContext, string>> } = {},
): DueRow[] {
  const times = normalizePromptTimes(promptTimes);
  const today = localDateStr(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return CONTEXTS.map((context, i) => {
    const at = times[context], atMin = timeToMin(at) ?? 0;
    const nextMin = i + 1 < CONTEXTS.length ? (timeToMin(times[CONTEXTS[i + 1]]) ?? 24 * 60) : 24 * 60;
    const rows = checkins.filter(c => c.date === today && c.context === context);
    // An auto snapshot alone is NOT a done check-in: check-ins are optional,
    // the snapshot is the record that matters.
    const checkinDone = rows.some(c => (c.answered ?? 0) > 0);
    const snapshotCaptured = rows.some(c => isSnapshotSource(c.altitudeSource))
      || snapshots.some(s => s.date === today && s.context === context
        && s.altitudeFt != null);
    const status: DueStatus = checkinDone ? 'done'
      : nowMin < atMin ? 'upcoming'
      : nowMin >= nextMin ? 'missed' : 'due';
    return { context, date: today, promptTime: at, status,
      checkinDone, snapshotCaptured };
  });
}
/** Context to preselect in the form: first due/missed, else next upcoming. */
export function suggestedContext(opts: Parameters<typeof dueCheckins>[0] = {}): CheckinContext {
  const rows = dueCheckins(opts);
  return (rows.find(r => r.status === 'due' || r.status === 'missed')
    || rows.find(r => r.status === 'upcoming') || rows[rows.length - 1]).context;
}

// --- Altitude + joins ---
export interface DayLike {
  date?: string | null; tripId?: string | null; kind?: string;
  sleepFt?: number | null; maxFt?: number | null; label?: string;
}
/** Altitude for a date from trip days: actual sleep wins, then planned/prior
 *  sleep, then actual/planned max. Prefers `tripId` when given. */
export function altitudeForDate(days: DayLike[] = [], date: string, tripId: string | null = null) {
  const same = days.filter(d => d.date === date);
  const pool = tripId && same.some(d => d.tripId === tripId)
    ? same.filter(d => d.tripId === tripId) : same;
  const pick = (kind: string | null, field: 'sleepFt' | 'maxFt', source: string) => {
    const d = pool.find(x => (kind ? x.kind === kind : x.kind !== 'actual') && x[field] != null);
    return d ? { altitudeFt: d[field] as number, altitudeSource: source, label: d.label || '' } : null;
  };
  return pick('actual', 'sleepFt', 'actual-day sleep')
    || pick(null, 'sleepFt', 'planned-day sleep')
    || pick('actual', 'maxFt', 'actual-day max')
    || pick(null, 'maxFt', 'planned-day max')
    || { altitudeFt: null as number | null, altitudeSource: '', label: '' };
}
export const checkinsForDate = (checkins: Checkin[], date: string | null): Checkin[] =>
  checkins.filter(c => c.date === date)
    .sort((a, b) => CONTEXTS.indexOf(a.context) - CONTEXTS.indexOf(b.context));

// --- CSV (flat: one column per item) ---
export const CHECKIN_FIELDS = ['id', 'date', 'context', 'timestamp',
  'snapshotTimestamp', 'checkinTimestamp', 'altitudeFt',
  'altitudeSource', 'gpsAltM', 'baroAltM', 'pressureHpa', 'altAccuracyM', 'tripId', 'composite', 'composite100', 'answered', 'total',
  'complete', ...CHECKIN_ITEMS.map(i => i.key), 'note', 'createdAt', 'updatedAt'];
export function checkinsToCsv(checkins: Checkin[]): string {
  return toCsv(checkins.map(c => ({ ...c, ...c.answers })), CHECKIN_FIELDS);
}
export const isCheckinCsvHeader = (head: string[]): boolean =>
  head.includes('context') && head.includes('headache') && head.includes('composite');

// --- Altitude snapshots (automatic; check-ins optional) ---
// At each scheduled time (morning/midday/evening) the phone captures an
// altitude snapshot regardless of whether a feeling check-in happens,
// then notifies: tap opens the optional check-in for that context.
// Ignoring/dismissing the notification loses nothing — the snapshot is
// already stored with its timestamp. A manual snapshot before the
// scheduled time (check-in snapshot, or a flexible-timing "Snapshot now"
// highpoint snapshot for midday — midday means whenever you're highest)
// satisfies that context: no auto duplicate, no notification.
// Multiple snapshots per day are allowed and kept; day max is simply the
// highest timestamped snapshot (vs optional session / manual / Garmin).
export type SnapshotKind = 'scheduled-auto' | 'manual-checkin' | 'highpoint';
export interface SnapshotRecord {
  id: string; date: string; context: CheckinContext; kind: SnapshotKind;
  timestamp: string; altitudeFt: number | null; source: string;
  gpsAltM: number | null; baroAltM: number | null; pressureHpa: number | null;
  altAccuracyM: number | null; note: string; createdAt: string;
}
export function normalizeSnapshotRecord(raw: Record<string, any> = {}): SnapshotRecord {
  const context: CheckinContext = CONTEXTS.includes(raw.context) ? raw.context : 'midday';
  const kind: SnapshotKind = ['scheduled-auto', 'manual-checkin', 'highpoint']
    .includes(raw.kind) ? raw.kind : 'highpoint';
  const timestamp = raw.timestamp || new Date().toISOString();
  const num = (v: unknown) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  return { id: raw.id || newId(),
    date: raw.date || localDateStr(new Date(timestamp)), context, kind, timestamp,
    altitudeFt: num(raw.altitudeFt), source: raw.source || raw.altitudeSource || '',
    gpsAltM: num(raw.gpsAltM), baroAltM: num(raw.baroAltM),
    pressureHpa: num(raw.pressureHpa), altAccuracyM: num(raw.altAccuracyM),
    note: raw.note || '', createdAt: raw.createdAt || new Date().toISOString() };
}
export interface AutoSnapshotDue { context: CheckinContext; date: string; promptTime: string }
export const isAutoSnapshot = (c: { altitudeSource?: string; source?: string }): boolean =>
  String(c.altitudeSource || c.source || '').startsWith('auto snapshot');
export const isSnapshotSource = (src?: string): boolean =>
  String(src || '').startsWith('check-in snapshot')
  || String(src || '').startsWith('auto snapshot')
  || String(src || '').startsWith('highpoint snapshot');
/** Prompt for the optional check-in only when it has not been done. A
 *  manual check-in already answered (whenever) means no notification. */
export const shouldPromptCheckin = (
  row: { answered?: number } | null | undefined,
): boolean => !row || (row.answered ?? 0) === 0;
/** Contexts whose scheduled time has passed today (within `windowMin`
 *  after it, so a phone that was off all day doesn't backfill stale
 *  altitudes) with no snapshot yet for that context. A manual check-in
 *  WITHOUT a snapshot does not satisfy this — altitude at a timestamp is
 *  the point — but a manual/highpoint snapshot does, whenever taken. */
export function autoSnapshotsDue(
  { now = new Date(), checkins = [], snapshots = [], promptTimes, windowMin = 180 }:
  { now?: Date;
    checkins?: { date?: string | null; context?: string; answered?: number;
                 altitudeSource?: string }[];
    snapshots?: { date?: string | null; context?: string;
                  altitudeFt?: number | null }[];
    promptTimes?: Partial<Record<CheckinContext, string>>; windowMin?: number } = {},
): AutoSnapshotDue[] {
  const times = normalizePromptTimes(promptTimes);
  const today = localDateStr(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return CONTEXTS.flatMap(context => {
    const atMin = timeToMin(times[context]) ?? 0;
    if (nowMin < atMin || nowMin > atMin + windowMin) return [];
    const satisfied = checkins.some(c => c.date === today && c.context === context
        && isSnapshotSource(c.altitudeSource))
      || snapshots.some(s => s.date === today && s.context === context
        && s.altitudeFt != null);
    return satisfied ? [] : [{ context, date: today, promptTime: times[context] }];
  });
}
/** Merge a save into the existing date+context row without losing either
 *  half: an auto snapshot landing after a manual check-in keeps the
 *  answers; a manual check-in after an auto snapshot keeps the snapshot
 *  altitude and its timestamp, adding answers + check-in timestamp. The
 *  first snapshot for a context is the one kept on the check-in row
 *  (later snapshots live in the snapshots table and still count). */
export function mergeCheckinSave(
  existing: Checkin | null, incomingRaw: Record<string, any>,
): Checkin {
  const incoming = normalizeCheckin(incomingRaw);
  if (!existing) return incoming;
  const answers = incoming.answered > 0 ? incoming.answers : existing.answers;
  const snapHolder = existing.snapshotTimestamp || isSnapshotSource(existing.altitudeSource)
    ? existing : incoming;
  const checkinTimestamp = incoming.answered > 0
    ? (incoming.checkinTimestamp || incoming.timestamp) : existing.checkinTimestamp;
  const snapshotTimestamp = snapHolder.snapshotTimestamp
    || (isSnapshotSource(snapHolder.altitudeSource) ? snapHolder.timestamp : null);
  return normalizeCheckin({
    ...existing, ...incoming, id: existing.id, createdAt: existing.createdAt,
    answers,
    note: incoming.answered > 0 ? (incoming.note || existing.note)
      : (existing.answered > 0 ? existing.note : incoming.note),
    altitudeFt: snapHolder.altitudeFt, altitudeSource: snapHolder.altitudeSource,
    gpsAltM: snapHolder.gpsAltM, baroAltM: snapHolder.baroAltM,
    pressureHpa: snapHolder.pressureHpa, altAccuracyM: snapHolder.altAccuracyM,
    overnightHrvMs: incoming.overnightHrvMs ?? existing.overnightHrvMs,
    overnightRestingHrBpm: incoming.overnightRestingHrBpm
      ?? existing.overnightRestingHrBpm,
    snapshotTimestamp, checkinTimestamp,
    timestamp: checkinTimestamp || snapshotTimestamp || incoming.timestamp,
    updatedAt: new Date().toISOString(),
  });
}
