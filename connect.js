// @ts-check
// Honest static-PWA connect helpers. No secrets are stored, logged, or sent:
// Strava client ID is public; OAuth code exchange needs a backend (client secret).
export function stravaAuthorizeUrl(clientId, redirectUri, state) {
  const id = String(clientId || '').trim();
  if (!/^\d+$/.test(id)) return null;
  const u = new URL('https://www.strava.com/oauth/authorize');
  u.searchParams.set('client_id', id);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'read,activity:read_all');
  u.searchParams.set('approval_prompt', 'auto');
  if (state) u.searchParams.set('state', state);
  return u.toString();
}
export function parseOAuthCallback(search) {
  const p = new URLSearchParams(search || '');
  return { code: p.get('code'), scope: p.get('scope'), state: p.get('state'), error: p.get('error') };
}
// Validate a Garmin export JSON the user downloaded themselves (no key involved).
export function summarizeGarminJson(text) {
  let data; try { data = JSON.parse(text); } catch { return { ok: false, error: 'Not JSON' }; }
  const rows = Array.isArray(data) ? data : (data.days || data.health || data.records || []);
  if (!Array.isArray(rows) || !rows.length) return { ok: false, error: 'No day records found (expected array or {days:[...]})' };
  const fields = new Set(); rows.forEach(r => Object.keys(r || {}).forEach(k => fields.add(k)));
  return { ok: true, count: rows.length, fields: [...fields].sort() };
}
// Parse a Garmin daily-health JSON export into morning check-in watch fields.
// Accepts an array or {days|health|records:[...]}; each row needs a date.
const GARMIN_ALIASES = {
  overnightHrvMs: ['overnightHrvMs','hrvMs','hrv','HRV','lastNightAvgHrv','hrvLastNightAvg'],
  overnightRestingHrBpm: ['overnightRestingHrBpm','restingHrBpm','restingHr','restingHeartRate','restingHR'],
  garminRecoveryHours: ['garminRecoveryHours','recoveryHours','recoveryTimeHours'],
  garminTrainingStatus: ['garminTrainingStatus','trainingStatus'],
  garminTrainingLoad: ['garminTrainingLoad','trainingLoad'],
  garminBodyBattery: ['garminBodyBattery','bodyBattery','bodyBatteryAtWake'],
  garminStress: ['garminStress','stress','avgStress','averageStress'],
  garminRest: ['garminRest','rest'],
  garminAltitudeAcclimationFt: ['garminAltitudeAcclimationFt','altitudeAcclimationFt','altitudeAcclimation'],
  garminSleepHours: ['garminSleepHours','sleepHours'],
  garminSleepScore: ['garminSleepScore','sleepScore'],
  garminSpo2Avg: ['garminSpo2Avg','spo2Avg','averageSpo2','avgSpo2'],
};
export function parseGarminDailyJson(text) {
  let data; try { data = JSON.parse(text); } catch { return { ok: false, error: 'Not JSON', rows: [] }; }
  const raw = Array.isArray(data) ? data : (data.days || data.health || data.records || []);
  if (!Array.isArray(raw) || !raw.length)
    return { ok: false, error: 'No day records found (expected array or {days:[...]})', rows: [] };
  const rows = [];
  for (const r of raw) {
    const date = String(r?.date || r?.day || r?.calendarDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const row = { date, context: 'morning', answers: {} };
    for (const [field, aliases] of Object.entries(GARMIN_ALIASES)) {
      const v = aliases.map(a => r[a]).find(v => v != null && v !== '');
      if (v != null) row[field] = typeof v === 'string' && field !== 'garminTrainingStatus'
        && field !== 'garminRest' && !Number.isNaN(Number(v)) ? Number(v) : v;
    }
    if (Object.keys(row).length > 3) rows.push(row);
  }
  return rows.length ? { ok: true, rows }
    : { ok: false, error: 'No dated Garmin health fields found', rows: [] };
}
