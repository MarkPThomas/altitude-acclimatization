# Native path — optional modules beyond the PWA

Start PWA; add native only where the browser can't reach. No refactor yet —
this is the map so today's code stays portable.

## Shared pure core (portable as-is)

ES modules, no DOM/storage; run unchanged in React Native (Hermes) and
unit-test in Node. For Jetpack Compose they are a spec to port, not reuse.

| File | Core logic |
|---|---|
| `model.js` | Acclimatization equations/params, corrected/legacy decay |
| `trips.js` | Planned/actual merge, model series, SpO₂-by-date linking |
| `checkins.js` | 1–5 symptom scales, composite, due logic |
| `importers.js` | GPX/TCX/FIT parsers (pure except `parseActivityFile` File arg) |
| `altimeter.js` | Pressure↔altitude math; sensor reads are feature-detected |
| `chart.js` | Series/scale math (canvas drawing is the only PWA part) |
| `seed-data.json`, `trips-seed.json` | Data, any platform |

Not portable: `app.js` (DOM UI), `store.js` (IndexedDB), `sw.js`,
`index.html`/`styles.css`. UI is rewritten per platform; logic is not.

## Platform adapters (one interface, three implementations)

Core code calls these; PWA/RN/JPC each supply an implementation.
Keep signatures async, plain-data in/out, no platform types leaking in.

```ts
interface Storage {           // PWA: IndexedDB · RN: expo-sqlite · JPC: Room
  getAll(collection): Promise<Record[]>
  put(collection, record): Promise<void>   // UUID + updatedAt + tombstone
  exportBundle(): Promise<string>; importBundle(json): Promise<void>
}
interface Sensors {           // barometer is the native prize (S24 has one)
  pressureHpa(): Promise<number|null>      // PWA: null · RN/JPC: real sensor
  gpsAltitude(): Promise<{m, accuracyM}|null>
}
interface Oximeter {          // Bluetooth LE pulse oximeter, native only
  scan(): AsyncIterable<Device>; connect(id): Promise<Session>
  readings(): AsyncIterable<{spo2, pi, hr}>  // Innovo is manual-only today
}
interface Notify { schedule(id, atMs, title, body); cancel(id) }
  // check-in prompts 07:30/13:00/21:00; PWA: in-app banner only
interface Files { pickActivityFile(): Promise<ArrayBuffer|null> } // FIT/GPX/TCX
interface Sync { push(records); pull(sinceMs) }  // see SYNC-DESIGN.md; Supabase REST, fetch-only
```

## React Native path (preferred)

- **Expo first** (managed workflow): `expo-sqlite`, `expo-sensors`
  (barometer), `expo-location`, `expo-notifications`,
  `expo-document-picker`/`expo-file-system`, `expo-speech` if needed.
  EAS Build for a sideloadable APK; no Play Store required.
- **Bare RN** only if a needed module lacks an Expo config plugin.
- **Bluetooth**: `react-native-ble-plx` (config plugin under Expo).
- **New Architecture**: default in current RN; custom native code as
  TurboModules (typed JS↔native), Fabric for UI. Avoid old bridge modules.
- **Code sharing**: monorepo — `packages/core` (the pure modules above,
  converted to TypeScript once), `apps/pwa`, `apps/mobile`. Same tests
  run against core for both. This is the main reason RN beats JPC here.

## Jetpack Compose path

Kotlin + Compose, Room, SensorManager (barometer), WorkManager
(notifications/sync), BluetoothGatt. Best Android-native feel, smallest
APK, direct Health Connect access. Cost: **every pure module ported to
Kotlin and maintained twice** (model, trips, importers ≈ 600 lines +
tests), or core kept in JS via an embedded engine (ugly). Choose only
if Android-only forever and Health Connect/barometer fidelity dominate.

## Decision matrix

| Need | PWA | RN/Expo | JPC |
|---|---|---|---|
| Offline log/model/chart | ✅ today | ✅ | ✅ |
| Real barometer | ❌ Chrome blocks it | ✅ expo-sensors | ✅ |
| BLE oximeter auto-log | ❌ | ✅ ble-plx | ✅ |
| Reliable check-in prompts | ⚠️ banner only | ✅ notifications | ✅ |
| Garmin file import | ✅ | ✅ | ✅ |
| Health Connect read | ❌ | ⚠️ community module | ✅ first-class |
| Share logic with PWA | — | ✅ same core | ❌ port |
| iOS later | ✅ | ✅ | ❌ |
| Build/maintain cost | lowest | medium | highest (×2 logic) |

## Migration triggers (any one justifies RN shell)

1. Barometer altitude wanted in the field (GPS altitude too noisy).
2. BLE oximeter bought — auto SpO₂/PI/HR beats manual entry in a tent.
3. Check-in prompts must fire with app closed.
4. Background sync / Health Connect import becomes a daily habit.

Dec 17, 2026: PWA is the canonical UI on phone too — the phone app is
exactly the bundled PWA in one full-screen WebView, no extra native
sections/tabs (Mark rejected Today/Altitude/Track around it, and the
first bundle's import-map/data-URL modules didn't load in Android
WebView; modules are now inlined as one classic script). Workflow:
iterate fast in the browser, proper device build when confident.

## What stays PWA regardless

Model exploration, chart comparison views, data export/analysis,
quick fixes mid-trip (no app-store review, instant deploy), desktop use.
