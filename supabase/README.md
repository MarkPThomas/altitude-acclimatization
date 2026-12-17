# Backend scaffold (not deployed)
Supabase: Postgres+RLS, Auth, Edge Functions. App stays offline-first; backend only online sync.
## Deploy (Mark, when ready)
1. Create Supabase project; enable Auth magic-link.
2. `supabase link --project-ref <ref>`; `supabase db push` (migration in supabase/migrations).
3. Secrets (never commit): `supabase secrets set STRAVA_CLIENT_ID=... STRAVA_CLIENT_SECRET=... APP_ORIGIN=https://markpthomas.github.io/altitude-acclimatization`
   SUPABASE_URL/ANON/SERVICE_ROLE are auto-provided to functions.
4. Strava app callback domain = `<ref>.supabase.co`; redirect `<project>/functions/v1/strava-oauth/callback`.
5. `supabase functions deploy backend-status strava-oauth strava-sync garmin-sync`
6. Client: set `window.ALTITUDE_BACKEND={url,anonKey}` (anon public, RLS-protected); absent = "sync isn't available yet" notice. Configured = client probes backend-status and reports reachable/not.
## TODO before real users
Encrypt tokens/keys at rest (Vault), OAuth state persistence/verify, refresh-token rotation, Garmin endpoint mapping/field verification, disconnect/revoke + data deletion, rate limits/audit.
