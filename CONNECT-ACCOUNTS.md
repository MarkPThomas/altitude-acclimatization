# Connect accounts — Garmin + Strava (spec, Dec 16, 2026)

Status: **UI placeholder only, nothing connected.** Buttons in the Log tab are
disabled on purpose. No fake connection, no secret fields in the PWA.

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

## Implemented in static PWA (Dec 16, 2026)
- Strava: user-entered public Client ID → OAuth authorize link (read,activity:read_all),
  callback `?code=` captured into a non-stored field, stripped from URL, copy-for-backend.
  Code exchange/refresh still backend-only.
- Garmin: key-creation instructions + do-not-paste warning; daily JSON export parsed
  locally (summary only, no auto-merge); FIT/GPX/TCX import remains offline route.
- No secrets stored/logged/committed; no fake connected state.
