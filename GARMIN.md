# Garmin Forerunner 965 — realistic sync paths (researched Dec 14, 2026)

## What the app does today (offline, no account)
Import an activity **file** (.fit/.gpx/.tcx) in the app: it parses on-device
(`importers.js`, library-free FIT subset), shows date/max/duration/profile, and
applies the max altitude to that date's actual day (sleep altitude stays manual).
How to get the file:
- **Garmin Connect web** (phone browser works; the Connect phone app has no file
  export): open the activity → gear menu → **Export Original** (a .zip containing
  the original .fit — unzip first), or Export to TCX / GPX.
- **USB from the watch**: Forerunner 965 mounts as storage; activities live under
  `Garmin/Activity/*.fit`. Copy the file to the phone and import it.
- Bulk history: Garmin account Data Management export (zip, can take days) —
  original FITs under `DI_CONNECT/...Uploaded-Files`. Import one by one for now.

FIT subset parsed: record messages only — timestamp, altitude/enhanced_altitude
(scale 5, offset 500 m), heart rate. Compressed-timestamp headers, developer
fields, and either endianness handled; CRCs not verified. GPX `<ele>`/TCX
`<AltitudeMeters>` are metres. Elevation gain shown is a raw positive-diff sum
(approximate — barometric/GPS noise inflates it).

## API paths (honest status)
- **Garmin Connect Personal API** (newer): self-serve key from Garmin Connect Web
  for **your own data only**, pull-only; Activity data as JSON & .FIT, Health JSON.
  Key expires in 30/90/180/365 days; exchange it for a 24 h OAuth2 token (no
  refresh tokens). This is the only sanctioned programmatic route for a personal
  app like this — but it needs a backend or a key pasted into the client (key =
  password-equivalent; do **not** commit it, and a static PWA cannot keep it
  secret). Not wired up; decision for Mark (see README open questions).
  Sources: https://developer.garmin.com/gc-developer-program/ and
  https://developer.garmin.com/gc-developer-program/personal/personal-faq
- **Business Developer Program**: for multi-user/commercial integrations
  (Starter: push-only, no history, limited users; Enterprise: more). Wrong tool
  for a one-person offline PWA.
- **Android Health Connect**: Garmin Connect (Android 14+) writes one-way to
  Health Connect — activity calories/cadence/distance/**elevation gained**/HR/
  speed/steps + wellness (sleep, weight, …). No altitude profile, no max
  altitude, no SpO2/HRV/Body Battery. A PWA cannot read Health Connect anyway
  (native Android API + per-type permissions); it would need a native wrapper,
  and even then elevation-gained ≠ day max. Source:
  https://support.garmin.com/en-GB?faq=JToBEy0jfe6pIygark2Ui5
- Unofficial Connect scraping libraries: fragile/blocked and against the spirit
  of the Personal API now existing — not used.

## Phone altimeter (Samsung S24)
- **Barometer**: the S24 has one, but Chrome does **not** expose it — there is no
  shipped `Barometer`/`PressureSensor` web interface; Chromium's Generic Sensor
  framework covers accelerometer/gyro/magnetometer/ambient-light (extra classes
  behind `#enable-generic-sensor-extra-classes`) with no PRESSURE backend.
  `altimeter.js` feature-detects anyway and falls back gracefully. Real pressure
  needs a native wrapper (e.g. Capacitor plugin over `Sensor.TYPE_PRESSURE`).
  Pressure→altitude also needs a sea-level reference (QNH): weather shifts it by
  tens of metres, so calibrate against a known altitude / local QNH that day
  (the app has a QNH field + calibration math, unit-tested).
- **GPS altitude**: Geolocation `coords.altitude` is metres above the **WGS84
  ellipsoid** (not mean sea level; geoid offset can be tens of metres), may be
  null, with `altitudeAccuracy` (~95%) when provided. The app shows both and
  fills the log form for you to confirm. Manual entry always available.

## Garmin fields + API sync spec (Dec 16, 2026)
Manual morning check-in (offline, source=manual): overnightHrvMs, overnightRestingHrBpm,
garminRecoveryHours, garminTrainingStatus, garminTrainingLoad, garminBodyBattery,
garminStress, garminRest, garminAltitudeAcclimationFt. Compare Garmin acclimation vs SA/CA/AA.
API sync (not wired, no key handling in PWA): Personal API key route, own data pull-only;
backend/token exchange holds key (never commit/paste into static PWA); pull Health/Activity
JSON+FIT when online (e.g. Plaza de Mulas Wi-Fi), map to same fields, source=garmin-api,
dedupe by date, manual wins on conflict unless Mark chooses. Verify field availability
(HRV/Body Battery/Training Status/Altitude Acclimation may be summary-only) before promising.
