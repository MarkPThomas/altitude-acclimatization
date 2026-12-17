// @ts-check
// Client sync stub: disabled unless window.ALTITUDE_BACKEND={url,anonKey} configured.
// Anon key is public by design (RLS protects data); never put service/secret keys here.
export function backendConfig(g=globalThis){const c=g.ALTITUDE_BACKEND;return c?.url&&c?.anonKey?c:null}
export function backendEnabled(g=globalThis){return !!backendConfig(g)}
export async function callBackend(path,{method='POST',token,body}={},g=globalThis){
  const c=backendConfig(g); if(!c) throw new Error('backend not configured');
  const r=await fetch(`${c.url}/functions/v1/${path}`,{method,headers:{apikey:c.anonKey,Authorization:`Bearer ${token||c.anonKey}`,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  if(!r.ok) throw new Error(`backend ${r.status}`); return r.json();
}
export const stravaStart=(t,g)=>callBackend('strava-oauth/start',{token:t},g);
export const stravaSync=(t,g)=>callBackend('strava-sync',{token:t},g);
export const garminSync=(t,g)=>callBackend('garmin-sync',{token:t},g);
