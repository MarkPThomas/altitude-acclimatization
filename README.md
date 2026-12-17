# Altitude / Acclimatization app

Offline-first PWA for Mark's Samsung Android: log SpO2/PI/HR at altitude, track
trips planned-vs-actual against his spreadsheet acclimatization model, import
Garmin activity files, and use phone GPS altitude. Vanilla JS, **no build step,
no CDN** — every asset is local and cached by the service worker (cache v10).
Repo: https://github.com/MarkPThomas/altitude-acclimatization

## Run / test
- Serve: `npm run serve` (or any static server), open on phone, "Install app".
  Service workers + IndexedDB need http(s) or localhost; `file://` degrades to in-memory.
- Test: `npm test` — `node:test`, no dependencies (67 tests).

## Architecture
| File | Role |
|---|---|
| `index.html` / `styles.css` | Tabs: **Current Trip** (optional remembered planned trip, actuals override day-by-day, warped SA/CA, edit day altitudes) \| **Trip Viewer** (browse combo box, combo box + Edit title (unique)) \| **Trip Builder** (new trips, add/remove/edit days) \| Log (check-ins, Garmin, altimeter, SpO2) |
| `model.js` | Pure model (equations/params in MODEL.md) |
| `trips.js` | Trips/days: planned+actual merge (actual wins, planned preserved), model per series, SpO2-by-date linking, export bundle v4 (+prefs; v3/v2 import) |
| `importers.js` | Offline GPX/TCX/FIT parsers (library-free FIT subset) → date/max/duration/profile |
| `altimeter.js` | Barometer feature-detect (absent in Chrome — see GARMIN.md), GPS altitude w/ accuracy, pressure↔altitude QNH math |
| `checkins.js` | Feeling check-ins: items/scales, composite, prompt due logic, altitude-by-date, CSV, overlay join |
| `store.js` | IndexedDB v3 collections (entries/trips/days/activities/checkins/settings), memory fallback, CSV helpers |
| `units.js` | Pure SI/Imperial conversions + formatting (altitude ft↔m, distance mi↔km, temp °F↔°C), form-input conversion |
| `chart.js` | Canvas: SA/CA/AA smooth (no nodes); sleep ● / highpoint ▲ day nodes (filled recorded, hollow planned, half assumed) — hover query, click pin; 3 stacked aligned panels altitude (min 0) / feeling (stacked/individual, 1–5) / combined blood: SpO2 % left 70–100 (filled PI≥3%, red ✕ PI<3%), HR bpm + HRV ms two right axes side by side, hover any node precise values, shared day divides/ticks/hover line, legend line swatches; day table is accessible alternative |
| `seed-data.json` | 12 Leadville SpO2 readings |
| `trips-seed.json` | Planned South America trip (45 days, Itinerary tab) + prior profiles (Denali/Peru/Mexico/CA14ers/Africa workbook tabs), source-labelled, no invented dates |
| `MODEL.md` / `GARMIN.md` / `CONNECT-ACCOUNTS.md` | Model + Garmin realities; Garmin/Strava connect spec (backend required, buttons disabled) |
| `NATIVE.md` | Optional React Native / Jetpack Compose path: portable pure core, platform adapters (barometer, BLE oximeter, notifications), decision matrix, migration triggers |
| `tests/` | Model, parsers (GPX/TCX/FIT fixtures), merge, altimeter, store |

## Units — Imperial ⇄ SI
One tap on the header toggle (**Imperial · ft** / **SI · m**) swaps every
altitude/elevation/gain display, both chart axes, and all altitude form
inputs between ft and m; the preference persists (localStorage + settings
store). Toggling re-expresses values already typed in forms instead of
reinterpreting them. Display/input only: canonical storage is unchanged —
altitudes in feet (`*Ft` fields), Garmin gain/profile in metres
(`gainM`/`eleM`) — so seed data, exports, and the model never change with
the toggle. `units.js` also carries mi↔km and °F↔°C conversion/formatting
for distance/temperature displays (none shown yet).

Data stays on-device (IndexedDB). Export = one JSON bundle v3 (entries+trips+
days+activities+check-ins+prompt times) or entries/check-ins CSV; import accepts
bundle v3/v2, legacy entries array, or either CSV.

## Feeling check-ins
Morning/midday/evening, big 1–5 tap targets, **1 = none/best → 5 = worst** on
every row: headache, nausea/appetite, dizziness, fatigue, breathlessness at
rest, cough, mood/overall, plus sleep quality (morning only) and exertion
(evening only). Composite = mean of answered rows except exertion (load, not
symptom). Prompt times configurable (default 07:30/13:00/21:00); a banner in
the app flags due/missed check-ins today. Notification reality: an offline PWA
cannot reliably wake at a set time (no server push; periodic sync undependable)
— notifications fire only while the app is open with permission; phone alarms
are the guaranteed nudge. Check-ins store date + context + altitude (from the
actual/planned day, editable) + optional note, joining to SpO2 entries and
model rows by date/context for later cross-reference (MODEL.md).
PI < 3% flagged **suspect**. SpO2 is one signal among several; symptoms/trends
override any single number. Not medical advice; model is a comparison tool,
not a safety predictor (see MODEL.md article alignment).

## ⚠️ Model correction flag
Sheet decay `EXP(-B/τ)` compounds super-exponentially; intended `EXP(-1/τ)`.
**Default corrected**; uncheck in app for legacy sheet values. MODEL.md has the
full analysis, the gid-135378648 chart→source map (3 charts → Itinerary-g /
noCO / Copy, identical model, different inputs), and the Itinerary vs
Itinerary-g Long planned-day discrepancies. Workbook not edited; Mark to confirm.

## Open questions
- Confirm corrected-vs-legacy default; `Formulas`-tab τ bands/weights dead? ω unused — drop?
- Which planned tab is canonical where Itinerary ≠ Itinerary-g Long (Dec 18–19, 24, 29–30, Jan 4, 17–19)?
- Garmin Personal API: wire up later (needs backend/key handling) or stay file-import? (GARMIN.md)
- Native wrapper (Capacitor) for real barometer + Health Connect, or stay pure PWA?
- Sync backend + repo name/visibility; one-handed/glove logging test.
- Check-in prompt times / item wording right for the trip? Composite weighting (equal now)?

## Sync
Fully offline by default. `sync.js` is sync-ready (envelope, outbox, LWW/tombstone merge, local-only adapter, config-gated Supabase stub); cloud backend deferred. See [SYNC.md](SYNC.md).

## Layout (Dec 15)
Graph display starts at trip start (Dec 11 travel day); Dec 1–10 home
baseline is prior state in the SA/CA computation only, never displayed,
no toggle. Planned nodes are stroke-only in series color; past lines are
heavier/full-color, future lighter/grayscale-ish; orange vertical today
line with boxed date on the day axis; left axis legend = altitude (ft/m),
SpO2 in own panel (70–100, extends below if data does); feeling 1–5. Trip titles +
titles are editable via Edit beside the combo box, must be unique, and persist;
sleep/max edits (past actual, future planned, builder days) persist and
ride export bundle v4 with tab/trip prefs.
