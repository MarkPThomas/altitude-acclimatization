// @ts-check
/**
 * @typedef {'morning'|'midday'|'evening'} CheckinContext
 * @typedef {{key: string, label: string, scale: string[],
 *   contexts?: string[], inComposite?: boolean}} CheckinItem
 * @typedef {Record<string, number>} CheckinAnswers
 * @typedef {{composite: number|null, composite100: number|null,
 *   worst: number|null, answered: number, total: number,
 *   complete: boolean}} CheckinScore
 * @typedef {Record<string, any> & {id: string, date: string|null,
 *   context: CheckinContext, timestamp: string, answers: CheckinAnswers,
 *   altitudeFt: number|null, altitudeSource: string, tripId: string|null,
 *   overnightHrvMs: number|null, overnightRestingHrBpm: number|null,
 *   garminRecoveryHours: number|null, garminTrainingStatus: string,
 *   garminTrainingLoad: number|null, garminBodyBattery: number|null,
 *   garminStress: number|null, garminRest: string,
 *   garminAltitudeAcclimationFt: number|null, garminSleepHours: number|null,
 *   garminSleepScore: number|null, garminSpo2Avg: number|null, garminSource: string,
 *   note: string, createdAt: string, updatedAt: string} & CheckinScore} Checkin
 * @typedef {Record<string, string>} PromptTimes
 */
// Prompted feeling check-ins (morning / midday / evening). Pure functions;
// storage in store.js, UI in app.js.
//
// Scale direction is CONSISTENT for every item: 1 = none / best, 5 = worst /
// most. (Mood 1 = great, sleep 1 = slept great.)
// Composite symptom score = mean of answered items, so 1.0 = feeling fine, 5.0 = worst on
// everything answered. Partial check-ins score over the items answered.
//
// Join keys for later cross-reference: `date` ('YYYY-MM-DD', local) + `context`
// ('morning'|'midday'|'evening') join to SpO2 entries (timestamp date prefix,
// contextCategory where it matches) and to trip days / model rows (date).
import { newId, toCsv } from './store.js';

/** @type {CheckinContext[]} */
export const CONTEXTS = ['morning', 'midday', 'evening'];
/** @type {PromptTimes} */
export const DEFAULT_PROMPT_TIMES = { morning: '07:30', midday: '13:00', evening: '21:00' };

// scale[i] describes value i+1. `contexts` omitted = asked every check-in.
/** @type {CheckinItem[]} */
export const CHECKIN_ITEMS = [
  { key: 'headache', label: 'Headache',
    scale: ['none', 'mild', 'moderate', 'bad', 'severe'] },
  { key: 'nausea', label: 'Nausea/appetite',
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
  { key: 'mood', label: 'Mood/overall',
    scale: ['great', 'good', 'okay', 'low / rough', 'awful'] },
];
/** @type {(context: string|undefined) => CheckinItem[]} */
export const itemsForContext = context =>
  CHECKIN_ITEMS.filter(i => !i.contexts || i.contexts.includes(context));

const validAnswer = v => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};
/** Keep only this context's items with integer 1–5 answers; drop the rest. */
/** @param {Record<string, any>} [answers] @param {string} [context]
 *  @returns {CheckinAnswers} */
export function cleanAnswers(answers = {}, context) {
  const out = {};
  for (const item of itemsForContext(context)) {
    const v = validAnswer(answers[item.key]);
    if (v != null) out[item.key] = v;
  }
  return out;
}
/** Composite over answered symptom items. Null if none. */
/** @param {Record<string, any>} [answers] @param {string} [context]
 *  @returns {CheckinScore} */
export function scoreCheckin(answers = {}, context) {
  const clean = cleanAnswers(answers, context);
  const scored = itemsForContext(context).filter(i => i.inComposite !== false);
  const vals = scored.map(i => clean[i.key]).filter(v => v != null);
  const composite = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  return { composite,
    composite100: composite == null ? null : Math.round((composite - 1) / 4 * 100),
    worst: vals.length ? Math.max(...vals) : null,
    answered: Object.keys(clean).length, total: itemsForContext(context).length,
    complete: Object.keys(clean).length === itemsForContext(context).length };
}
/** @param {Record<string, any>} [raw] @returns {Checkin} */
export function normalizeCheckin(raw = {}) {
  const context = CONTEXTS.includes(raw.context) ? raw.context : 'morning';
  // CSV rows carry answers flat; bundle/UI rows nest them under `answers`.
  const answers = cleanAnswers(raw.answers || raw, context);
  const score = scoreCheckin(answers, context);
  const num = v => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  const now = new Date().toISOString();
  return { id: raw.id || newId(),
    date: raw.date || String(raw.timestamp || '').slice(0, 10) || null,
    context, timestamp: raw.timestamp || now, answers, ...score,
    altitudeFt: num(raw.altitudeFt), altitudeSource: raw.altitudeSource || '',
    overnightHrvMs: num(raw.overnightHrvMs ?? raw.hrvMs ?? raw.hrv ?? raw.HRV),
    overnightRestingHrBpm: num(raw.overnightRestingHrBpm ?? raw.restingHrBpm
      ?? raw.restingHr ?? raw.restingHeartRate),
    garminRecoveryHours: num(raw.garminRecoveryHours ?? raw.recoveryHours),
    garminTrainingStatus: String(raw.garminTrainingStatus ?? raw.trainingStatus ?? ''),
    garminTrainingLoad: num(raw.garminTrainingLoad ?? raw.trainingLoad),
    garminBodyBattery: num(raw.garminBodyBattery ?? raw.bodyBattery),
    garminStress: num(raw.garminStress ?? raw.stress),
    garminRest: String(raw.garminRest ?? raw.rest ?? ''),
    garminAltitudeAcclimationFt: num(raw.garminAltitudeAcclimationFt ?? raw.altitudeAcclimationFt),
    garminSleepHours: num(raw.garminSleepHours ?? raw.sleepHours),
    garminSleepScore: num(raw.garminSleepScore ?? raw.sleepScore),
    garminSpo2Avg: num(raw.garminSpo2Avg ?? raw.spo2Avg ?? raw.averageSpo2),
    garminSource: String(raw.garminSource ?? (raw.garminRecoveryHours!=null||raw.garminBodyBattery!=null?'manual':'')),
    watchManual: raw.watchManual === true || raw.watchManual === 'true',
    fieldSources: (raw.fieldSources && typeof raw.fieldSources === 'object'
      && !Array.isArray(raw.fieldSources)) ? { ...raw.fieldSources } : {},
    tripId: raw.tripId || null, note: raw.note || '',
    createdAt: raw.createdAt || now, updatedAt: raw.updatedAt || now };
}

// --- Prompt schedule / due logic (local time) ---
/** @type {(d?: Date) => string} */
export const localDateStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const timeToMin = t => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** @param {Record<string, any>} [raw] @returns {PromptTimes} */
export function normalizePromptTimes(raw = {}) {
  return Object.fromEntries(CONTEXTS.map(c =>
    [c, timeToMin(raw[c]) != null ? raw[c] : DEFAULT_PROMPT_TIMES[c]]));
}
/** Status of today's three check-ins at `now`.
 *  done: saved today (partial counts). upcoming: prompt time not reached.
 *  due: prompt time passed, next prompt not yet reached (evening: until midnight).
 *  missed: window passed — a later prompt time arrived and it is still not done. */
/** @param {{now?: Date, checkins?: Checkin[],
 *    promptTimes?: PromptTimes}} [opts]
 *  @returns {Array<{context: string, date: string, promptTime: string,
 *    status: string}>} */
export function dueCheckins({ now = new Date(), checkins = [], promptTimes } = {}) {
  const times = normalizePromptTimes(promptTimes);
  const today = localDateStr(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const doneCtx = new Set(checkins.filter(c => c.date === today && answeredCount(c) > 0).map(c => c.context));
  return CONTEXTS.map((context, i) => {
    const at = times[context], atMin = timeToMin(at);
    const nextMin = i + 1 < CONTEXTS.length ? timeToMin(times[CONTEXTS[i + 1]]) : 24 * 60;
    const status = doneCtx.has(context) ? 'done'
      : nowMin < atMin ? 'upcoming'
      : nowMin >= nextMin ? 'missed' : 'due';
    return { context, date: today, promptTime: at, status };
  });
}
/** Context to preselect in the form: first due/missed, else next upcoming. */
/** @param {Parameters<typeof dueCheckins>[0]} [opts] @returns {string} */
export function suggestedContext(opts = {}) {
  const rows = dueCheckins(opts);
  return (rows.find(r => r.status === 'due' || r.status === 'missed')
    || rows.find(r => r.status === 'upcoming') || rows.at(-1)).context;
}

// --- Altitude + joins ---
/** Altitude for a date from trip days: actual sleep wins, then planned/prior
 *  sleep, then actual/planned max. Prefers `tripId` when given. Editable in UI. */
/** @param {Array<Record<string, any>>} [days] @param {string} [date]
 *  @param {string|null} [tripId]
 *  @returns {{altitudeFt: number|null, altitudeSource: string,
 *    label: string}} */
export function altitudeForDate(days = [], date, tripId = null) {
  const same = days.filter(d => d.date === date);
  const pool = tripId && same.some(d => d.tripId === tripId)
    ? same.filter(d => d.tripId === tripId) : same;
  const pick = (kind, field, source) => {
    const d = pool.find(x => (kind ? x.kind === kind : x.kind !== 'actual') && x[field] != null);
    return d ? { altitudeFt: d[field], altitudeSource: source,
      label: field === 'maxFt' ? (d.highpointLabel || '') : (d.campLabel || d.label || '') } : null;
  };
  return pick('actual', 'sleepFt', 'actual-day sleep')
    || pick(null, 'sleepFt', 'planned-day sleep')
    || pick('actual', 'maxFt', 'actual-day max')
    || pick(null, 'maxFt', 'planned-day max')
    || { altitudeFt: null, altitudeSource: '', label: '' };
}
/** @type {(checkins: Checkin[], date: string|null) => Checkin[]} */
export const checkinsForDate = (checkins, date) =>
  checkins.filter(c => c.date === date)
    .sort((a, b) => CONTEXTS.indexOf(a.context) - CONTEXTS.indexOf(b.context));
/** Per-day overlay join: merged trip day + AA_effective (merged model) +
 *  SpO2 entries + check-ins, all keyed by date. For chart + later analysis. */
/** @param {any[]} [merged] @param {any[]} [mergedModel]
 *  @param {any[]} [entries] @param {Checkin[]} [checkins] */
export function overlayByDate(merged = [], mergedModel = [], entries = [], checkins = []) {
  const aa = new Map(mergedModel.filter(r => r.date).map(r => [r.date, r.aaEffectiveFt]));
  return merged.map((r, i) => ({ date: r.date, index: i, label: r.campLabel || r.label,
    campLabel: r.campLabel || r.label || '', highpointLabel: r.highpointLabel || '',
    sleepFt: r.sleepFt, aaEffectiveFt: r.date && aa.has(r.date) ? aa.get(r.date)
      : (mergedModel[i]?.aaEffectiveFt ?? null),
    spo2: entries.filter(e => String(e.timestamp || e.datetimeLabel || '').startsWith(r.date || '\0'))
      .map(e => ({ spo2: e.spo2, pi: e.pi, contextCategory: e.contextCategory || null })),
    checkins: checkinsForDate(checkins, r.date)
      .map(c => ({ context: c.context, composite: c.composite, answers: c.answers })) }));
}

// --- Persistence / fill state / synced-field merge ---
export const answeredCount = c =>
  Object.keys(cleanAnswers(c?.answers || {}, c?.context)).length;
/** The check-in governing a date+context: most answers, then manual watch
 *  data, then latest update. Synced-only morning rows (Garmin seed, no
 *  answers) are still found so their fields pre-fill the form. */
export function findCheckinFor(checkins = [], date, context) {
  const rows = checkins.filter(c => c.date === date && c.context === context);
  return rows.sort((a, b) => answeredCount(b) - answeredCount(a)
    || Number(!!b.watchManual) - Number(!!a.watchManual)
    || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null;
}
/** Per-context fill state for the Morning/Midday/Evening buttons. */
export function checkinFillState(checkins = [], date) {
  return Object.fromEntries(CONTEXTS.map(context => {
    const c = findCheckinFor(checkins, date, context);
    const answered = c ? answeredCount(c) : 0;
    const total = itemsForContext(context).length;
    return [context, { answered, total, filled: answered > 0,
      complete: answered === total }];
  }));
}
// Fields a watch/account sync can supply. Feeling answers (incl. mood) are
// manual-only and are never touched by a merge.
export const WATCH_FIELDS = [
  ['overnightHrvMs', 'Overnight HRV (ms)'],
  ['overnightRestingHrBpm', 'Overnight resting HR (bpm)'],
  ['garminRecoveryHours', 'Garmin recovery (hours)'],
  ['garminTrainingStatus', 'Garmin Training Status'],
  ['garminTrainingLoad', 'Garmin Training Load'],
  ['garminBodyBattery', 'Garmin Body Battery'],
  ['garminStress', 'Garmin stress (avg)'],
  ['garminRest', 'Garmin rest'],
  ['garminAltitudeAcclimationFt', 'Garmin Altitude Acclimation (ft)'],
  ['garminSleepHours', 'Garmin sleep (hours)'],
  ['garminSleepScore', 'Garmin sleep score'],
  ['garminSpo2Avg', 'Garmin SpO2 avg (%)'],
];
const blank = v => v == null || v === '';
/** Merge synced watch fields into an existing check-in (or create one).
 *  Empty/synced fields pre-fill or update; a differing MANUAL value is kept
 *  and reported as a conflict for the user to resolve — choices[field] is
 *  'manual' (default) or 'synced'. Answers/note are never overwritten. */
export function mergeSyncedWatchFields(existing, synced = {},
    { source = 'garmin-api', choices = {} } = {}) {
  const base = existing ? normalizeCheckin(existing) : normalizeCheckin(synced);
  const fieldSources = { ...base.fieldSources };
  const conflicts = [], applied = [];
  const out = { ...base, answers: { ...base.answers } };
  for (const [field, label] of WATCH_FIELDS) {
    const incoming = synced[field];
    if (blank(incoming)) continue;
    const current = base[field];
    const isManual = fieldSources[field] === 'manual'
      || (!fieldSources[field] && (base.watchManual || base.garminSource === 'manual')
          && !blank(current));
    if (!blank(current) && String(current) !== String(incoming) && isManual
        && choices[field] !== 'synced') {
      conflicts.push({ field, label, manual: current, synced: incoming, source,
        date: base.date, context: base.context, checkinId: base.id });
      fieldSources[field] = 'manual';
      continue;
    }
    if (String(current ?? '') !== String(incoming)) applied.push(field);
    out[field] = incoming;
    fieldSources[field] = source;
  }
  out.fieldSources = fieldSources;
  if (applied.length && !out.watchManual) out.garminSource = source;
  return { record: normalizeCheckin(out), conflicts, applied };
}

// --- CSV (flat: one column per item) ---
export const CHECKIN_FIELDS = ['id', 'date', 'context', 'timestamp', 'altitudeFt',
  'altitudeSource', 'tripId', 'composite', 'composite100', 'answered', 'total',
  'complete', ...CHECKIN_ITEMS.map(i => i.key),
  'overnightHrvMs', 'overnightRestingHrBpm', 'garminRecoveryHours',
  'garminTrainingStatus', 'garminTrainingLoad', 'garminBodyBattery',
  'garminStress', 'garminRest', 'garminAltitudeAcclimationFt', 'garminSleepHours',
  'garminSleepScore', 'garminSpo2Avg', 'garminSource', 'note', 'createdAt', 'updatedAt'];
/** @param {Checkin[]} checkins @returns {string} */
export function checkinsToCsv(checkins) {
  return toCsv(checkins.map(c => ({ ...c, ...c.answers })), CHECKIN_FIELDS);
}
/** @type {(head: string[]) => boolean} */
export const isCheckinCsvHeader = head =>
  head.includes('context') && head.includes('headache') && head.includes('composite');
