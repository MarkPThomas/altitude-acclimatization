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
