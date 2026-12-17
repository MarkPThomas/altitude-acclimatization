# Altitude Acclimatization — native app (Expo / React Native)

Offline-first Android-first companion to the PWA in the parent folder. The
point of native: the Samsung S24's **barometer** and **background GPS** are
not reachable from a web page, so the phone can auto-log altitude instead of
transcribing the Garmin.

**Battery-first: no continuous recording, ever, by default.** Altitude
comes from snapshots, and **check-ins are optional** — the altitude at a
timestamp is what matters. At each scheduled time (morning/midday/evening)
the phone captures an **auto snapshot regardless**, stores it, and only
then sends a notification prompting for the optional feeling check-in;
tapping it opens Today at that context, ignoring it loses nothing.
**Midday is flexible — it means whenever you're highest:** the prominent
"Snapshot now — highpoint" button captures altitude + timestamp anytime,
counts as a midday/day-max candidate, and several snapshots per day are
kept, the highest timestamped one being the day max. A manual snapshot
before a scheduled time (check-in or highpoint) satisfies that context:
no auto duplicate, no notification. A manual check-in without a snapshot
does not block the auto snapshot, which merges in keeping the answers;
snapshot and check-in timestamps are stored separately. The **evening
snapshot sets sleep altitude, the morning one confirms it**; camp
altitude doesn't change overnight, so recording while you sleep would
only waste battery. Continuous tracking survives only as an **optional
explicit activity session** for day max/gain on a hike — start it heading
out, stop at camp (the app suggests stopping after ~30 min stationary).
The old night-window track median is fallback only, method always shown.
Auto-snapshots are on by default (Settings can turn them off or mute the
notification); they need background location permission, are GPS-only,
and Android may defer them by minutes (the real timestamp is stored). If
background capture fails, a one-time notification asks you to open the
check-in and capture in the foreground.

## What's in it

- `App.tsx` — tabs: **Today / Altitude / Track**. Altitude (default) is
  the canonical PWA UI bundled into a WebView (`scripts/bundle-pwa.js`
  generates `src/pwaHtml.ts` from the parent PWA; regenerate after PWA
  changes), so the phone shows exactly the browser product. Today/Track
  are native-only capture; their check-ins/snapshots/SpO2 bridge into the
  PWA store.
- `src/core/` — TypeScript port of the PWA pure core, equations/params
  unchanged: `model.ts` (acclimatization model), `units.ts`, `checkins.ts`
  (1–5 symptom scales, composite, due logic), `trips.ts` (planned/actual
  merge, model series, v3 export bundle), `altimeter.ts` (ISA pressure↔
  altitude), plus new `track.ts` (track points → day max / sleep altitude).
- `src/db.ts` — expo-sqlite, all on-device: snapshots (multiple/day),
  check-ins (optional, merged with snapshots), SpO2/PI/HR, track points,
  trip days (45 planned South America days seeded from
  `../trips-seed.json`), settings.
- `src/tracking.ts` — foreground GPS watch + background location task
  (TaskManager + Android foreground service), permission flow. Activity
  recording only; see sleep-altitude note above.
- `src/snapshot.ts` — altitude snapshot capture (manual/highpoint: GPS +
  barometer, foreground; scheduled-auto: GPS-only background).
- `src/autoSnapshots.ts` — periodic background task: auto-snapshot at each
  scheduled time regardless of check-in (3 h window, no stale backfill),
  then notify for the optional check-in; manual/highpoint snapshot
  satisfies the context (no duplicate, no notification).
- `src/notifications.ts` — post-snapshot optional-check-in notifications,
  deep-linking to Today at that context; local only.
- `src/core/graph.ts` + `src/screens/Graph.tsx` — interactive graph:
  recorded sleep/highpoint history, planned sleep/max, AA_effective/SA/CA
  curves: past actuals replace plan fieldwise and warp the whole future
  SA/CA curve (one continuous simulation), original planned SA/CA faint
  dashed behind; selected-trip SA/CA overlay (Denali/Peru/Mexico/CA14ers/
  Africa, remembered) against the model; shared persisted layer toggles
  (SA/CA/sleep/highpoint/planned/AA/SpO2/symptoms, same keys as PWA);
  sleep ● / highpoint ◆ day nodes (filled recorded, planned stroke-only
  no fill, half assumed; SA/CA/AA smooth, no nodes; AA thin/faded but on
  by default; past line heavier, future lighter grayscale; vertical
  today line + highlighted axis date; altitude min 0, SpO2 own stacked panel 70–100
  legends at top; display starts trip start Dec 11 — Dec 1-10 home
  baseline feeds computation only, no pre-trip toggle), tap node/day readout with
  SpO2/PI/HR + feeling, aligned feeling subplot below (stacked areas
  normalized to 1–5 or individual lines, category toggles, tap-syncs
  day), ft/m. Leadville Dec 11-14 actuals + 12 SpO2
  readings seeded idempotently (`src/seedLeadville.ts`).
- Screens: Today ("Snapshot now" highpoint button, today's snapshots,
  optional morning/midday/evening 1–5 check-in, SpO2/PI/HR form with
  low-PI warning), Track (optional activity session:
  start/stop, live GPS + barometer altitude, calibration, derive today's
  actual day), Trip Viewer (planned vs actual bars + model AA/SA/CA,
  guidance, editable trip title persisted in kv, prior-trip browse),
  Trip Builder (edit/add planned days' sleep/max altitudes + label,
  persisted in the days table), Settings (units, prompts, auto-snapshot
  toggle, JSON export).

An activity session records 30 s / 20 m High-accuracy GPS while it runs.
Background points are GPS-only (expo-sensors barometer streams
foreground-only); foreground points also carry pressure. Day max is a
rolling median (one GPS spike doesn't count). Sleep altitude comes from
the evening check-in snapshot (morning confirms; calibrated barometer
preferred, else GPS); only if there is no snapshot does it fall back to
the track's 22:00–05:00 median, then end-of-day — the method is always
shown. Check-ins store the snapshot's GPS/baro/pressure/accuracy fields.

## Honest install paths

### 1. Expo Go (quick look only — not the field setup)

`npm install && npx expo start`, scan the QR with Expo Go. Good for seeing
the UI and trying check-ins. Limits that matter here:

- **Background location does not work in Expo Go** on Android (the task
  needs the app's own foreground-service config). Foreground GPS only.
- Notifications, barometer, and SQLite generally work in Expo Go, but
  behavior can differ from the real build; don't validate the field
  workflow this way.
- Since SDK 53-ish Expo Go also can't be the distribution path — treat it
  as a preview. (This project pins SDK 52.)

### 2. EAS development build (recommended first real install)

A dev build is your own app binary with the native modules/config baked in;
JS still loads from your computer while developing, and background
location/barometer/SQLite behave as in production.

```bash
cd mobile
npm install
npm install -g eas-cli        # or use npx eas-cli
eas login                     # Mark's Expo account (free; create at expo.dev)
eas init                      # links project, writes projectId into app.json
eas build --profile development --platform android
```

EAS builds in the cloud (~10–20 min queue+build on free tier) and gives a
download link/QR for an APK. Install it on the S24 (allow "install unknown
apps" for the browser/files app), then `npx expo start --dev-client`.

### 3. Preview/production APK (sideload, no computer needed in the field)

```bash
eas build --profile preview --platform android     # standalone APK
# or: eas build --profile production --platform android
```

Both profiles build a sideloadable **APK** (not an AAB) on purpose: this is
a personal app, no Play Store. Download the APK to the phone, install,
grant location **"Allow all the time"** when prompted (Android sends you to
Settings for that choice), and set battery use to **Unrestricted** for the
app (Samsung optimization can otherwise kill background recording/prompts).
Before Ecuador: do one full test day — record a hike, lock the phone,
confirm points kept logging, stop at camp, do the evening check-in and
confirm the evening auto snapshot set the sleep altitude and its
notification opened the optional check-in, export JSON. No overnight
recording test needed — that is the point.

Local alternative if you ever install Android Studio: `npx expo prebuild`
then build with Gradle — no Expo account needed, more setup.

## What Mark must do vs what's ready

Ready: all code, config (`app.json` permissions/plugins, `eas.json`
profiles), seeded planned days, core tests. Not done / needs Mark:

1. Expo account + `eas login` + `eas init` (writes the projectId; the build
   service needs an owner). No credentials are in this repo.
2. Run the EAS build and install the APK; grant background location +
   unrestricted battery on the S24.
3. Field-test one day before relying on it (above). The Garmin stays the
   backup until the phone track proves itself.
4. Optional later: BLE pulse oximeter auto-log (needs a new oximeter +
   `react-native-ble-plx`), cloud sync (see `../SYNC.md`).

## Verify / develop

```bash
npm test          # core logic tests (Node type-stripping, no install needed
                  # beyond Node >= 22.6; tests import the real src/core TS)
npm install && npm run typecheck   # tsc --noEmit (needs deps installed)
npx expo start --dev-client        # after installing a dev build
```

Data: everything lives in SQLite on the phone. Settings → Export JSON
produces the same v3 bundle the PWA imports (plus `trackPoints`), so phone
data merges back into the PWA/desktop copy. Nothing is uploaded anywhere.
