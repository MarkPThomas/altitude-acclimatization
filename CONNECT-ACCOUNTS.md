# Connect accounts — Garmin + Strava (spec, Dec 16, 2026)

Status: **backend scaffolded, not deployed; nothing connected.** The Log tab
says so in one line ("Account sync isn't available yet…"); tapping Authorize /
Connect Garmin shows that notice instead of starting a dead-end flow. No fake
connection, no secret fields in the PWA. When a backend is configured
(`window.ALTITUDE_BACKEND`), the client probes `backend-status` and reports
reachable / not reachable.

## Why a backend is required
This app is a static PWA (GitHub Pages). Anything in its JS/HTML is public and
anything in browser storage is readable by scripts on the origin, so it cannot
hold: a Garmin Personal API key (password-equivalent), a Strava client secret,
or users' OAuth refresh tokens. A small backend (serverless functions + a
secrets store + per-user token storage) must own all of those; the PWA only
receives normalized data over HTTPS after the user signs in.

## Garmin (Personal API key)
- Each user creates their own key in Garmin Connect Web (own data only,
  pull-only; expires 30/90/180/365 days) and gives it to the **backend** over
  HTTPS — never pasted into the static page, never committed.
- Backend exchanges key → 24 h OAuth2 token (no refresh tokens; re-exchange),
  pulls Health/Activity JSON+FIT when online (e.g. Plaza de Mulas Wi-Fi), maps
  to check-in fields (HRV, resting HR, Body Battery, stress/rest, recovery,
  Training Status/Load, Altitude Acclimation), `source=garmin-api`, dedupe by
  date, manual entry wins on conflict. Verify each field is actually exposed
  before promising it in UI.
- Multi-user/commercial Garmin access is the separate Business Developer
  Program (Starter push-only/no history) — decide before offering Garmin
  connect to other people; Personal API terms are own-use.
- Disconnect = delete stored key server-side; tell user to revoke in Garmin.

## Strava (OAuth)
- Register a Strava API app; client secret lives only on the backend.
- Flow: PWA button → backend → Strava OAuth consent (read activities scope,
  least privilege) → backend stores refresh token per user, refreshes access
  tokens server-side, pulls activities → day max altitude/highpoint, exertion,
  past-trip profiles. Dedupe vs Garmin activities (same workout both places).
- Disconnect = backend deletes tokens + Strava deauthorize; data deletion
  option required before launch.

## Backend contract (minimum)
- Authenticated user accounts (who owns which tokens), encrypted token store,
  HTTPS-only, secrets in env/secret manager, rate-limit + audit log.
- Endpoints: `POST /connect/garmin`, `GET /auth/strava/start`,
  `GET /auth/strava/callback`, `POST /sync/:provider`, `POST /disconnect/:provider`.
- PWA states: not-connected / connecting / connected (last sync) / error /
  disconnected — only enable a button when its endpoint really works.
- Offline remains first-class: manual morning fields + FIT/GPX/TCX import
  need no account and no network.

## Implemented (Dec 17, 2026)
- Client: brief unavailable notice + attempt-triggered notification; backend
  probe (`backend-sync.js` → `backend-status` function) when configured.
  Strava/Garmin sync actions stay gated until sign-in + token storage exist.
- Backend scaffold (`supabase/`): schema+RLS, `backend-status` (public,
  booleans only), `strava-oauth` start/callback, `strava-sync`/`garmin-sync`
  501 stubs. Not deployed; no Supabase project, secrets, or users yet.
- Garmin daily JSON parsed locally (summary only); FIT/GPX/TCX import offline.
- No secrets stored/logged/committed; no fake connected state.
