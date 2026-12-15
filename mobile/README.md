# Altitude Acclimatization — native app (Expo / React Native)

Offline-first Android-first companion to the PWA in the parent folder. The
point of native: the Samsung S24's **barometer** and **background GPS** are
not reachable from a web page, so the phone can auto-log altitude instead of
transcribing the Garmin. Day max + sleep altitude are derived from the track.

**No APK has been built.** This is a complete, ready-to-build scaffold; the
build steps below need Mark's Expo account (free) — that part cannot be done
for him from here.

## What's in it

- `App.tsx` — tabs: **Today / Track / Trips / Settings**
- `src/core/` — TypeScript port of the PWA pure core, equations/params
  unchanged: `model.ts` (acclimatization model), `units.ts`, `checkins.ts`
  (1–5 symptom scales, composite, due logic), `trips.ts` (planned/actual
  merge, model series, v3 export bundle), `altimeter.ts` (ISA pressure↔
  altitude), plus new `track.ts` (track points → day max / sleep altitude).
- `src/db.ts` — expo-sqlite, all on-device: check-ins, SpO2/PI/HR, track
  points, trip days (45 planned South America days seeded from
  `../trips-seed.json`), settings.
- `src/tracking.ts` — foreground GPS watch + background location task
  (TaskManager + Android foreground service), permission flow.
- `src/notifications.ts` — daily check-in prompts 07:30 / 13:00 / 21:00,
  local notifications only.
- Screens: Today (morning/midday/evening 1–5 check-in, SpO2/PI/HR form with
  low-PI warning), Track (start/stop recording, live GPS + barometer
  altitude in ft or m, barometer calibration to GPS, derive today's actual
  day), Trips (planned vs actual bars + model AA/SA/CA and guidance),
  Settings (units toggle persisted, prompts, JSON export via share sheet).

Recording is 30 s / 20 m High-accuracy GPS. Background points are GPS-only
(expo-sensors barometer streams foreground-only); foreground points also
carry pressure. Day max is a rolling median (one GPS spike doesn't count);
sleep altitude is the median of 22:00–05:00 points if recording ran
overnight, else end-of-day — the method is always shown.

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
confirm points kept logging, stop, derive the day, export JSON.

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
