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
