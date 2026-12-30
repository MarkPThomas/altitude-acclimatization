// @ts-check
// Backend client: disabled unless window.ALTITUDE_BACKEND={url,anonKey} is
// configured at deploy time. The anon key is public by design (RLS protects
// data); service/secret keys never belong in the client.
export function backendConfig(g = globalThis) {
  const c = g.ALTITUDE_BACKEND;
  return c?.url && c?.anonKey ? c : null;
}
export function backendEnabled(g = globalThis) { return !!backendConfig(g); }

// What the user is told when they try a sync action with no backend access.
// Returns null when a backend is configured (caller proceeds / probes).
export function backendUnavailableNotice(g = globalThis) {
  return backendEnabled(g)
    ? null
    : "Account sync isn't available yet. Manual entry and file import work offline.";
}

// Probe the deployed backend-status function. Never throws; states:
// 'unconfigured' (no config), 'unreachable' (configured but no/bad reply),
// 'ready' (status endpoint answered; providers say what is wired server-side).
export async function probeBackend(g = globalThis, fetchFn = globalThis.fetch) {
  const c = backendConfig(g);
  if (!c) return { state: 'unconfigured' };
  try {
    const r = await fetchFn(`${c.url}/functions/v1/backend-status`, {
      headers: { apikey: c.anonKey, Authorization: `Bearer ${c.anonKey}` },
    });
    if (!r.ok) return { state: 'unreachable', status: r.status };
    const body = await r.json();
    return { state: 'ready', providers: body?.providers || {} };
  } catch {
    return { state: 'unreachable' };
  }
}

export async function callBackend(path, { method = 'POST', token, body } = {}, g = globalThis) {
  const c = backendConfig(g);
  if (!c) throw new Error('backend not configured');
  const r = await fetch(`${c.url}/functions/v1/${path}`, {
    method,
    headers: {
      apikey: c.anonKey,
      Authorization: `Bearer ${token || c.anonKey}`,
      'content-type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`backend ${r.status}`);
  return r.json();
}
export const stravaStart = (t, g) => callBackend('strava-oauth/start', { token: t }, g);
export const stravaSync = (t, g) => callBackend('strava-sync', { token: t }, g);
export const garminSync = (t, g) => callBackend('garmin-sync', { token: t }, g);

// Last successful sync per source (Mark, Dec 30): persisted so he can
// see if Strava/Garmin data is behind. Only a real successful sync
// records a time — an unavailable/offline attempt never does.
export const LAST_SYNC_KEY = 'altitude-last-sync';
export function readLastSync(storage = globalThis.localStorage) {
  try { return JSON.parse(storage?.getItem(LAST_SYNC_KEY) || '{}') || {}; }
  catch { return {}; }
}
export function recordLastSync(source, at = new Date(),
                               storage = globalThis.localStorage) {
  const all = readLastSync(storage);
  all[source] = at instanceof Date ? at.toISOString() : String(at);
  try { storage?.setItem(LAST_SYNC_KEY, JSON.stringify(all)); } catch {}
  return all;
}
/** Plain per-source line: timestamp, or never + why. */
export function lastSyncLine(source, lastSync = {}, unavailable = false) {
  const label = source === 'strava' ? 'Strava' : 'Garmin';
  const at = lastSync?.[source];
  if (at) return `${label} last updated ${String(at).replace('T', ' ').slice(0, 16)}`;
  return `${label} last updated: never` +
    (unavailable ? " — account sync isn't available yet" : '');
}
