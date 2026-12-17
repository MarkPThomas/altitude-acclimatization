# Data provenance — three layers (Dec 17, 2026)

Every value that can come from more than one source carries a provenance
label, and higher layers are never overwritten by lower ones.

## Layers, highest authority first

1. **Manual entry (recorded).** What the user typed/confirmed in the app.
   Wins over everything. Sync and inference may *propose* a different value
   beside it; they never replace it silently.
2. **Deterministic third-party sync (recorded).** Calculated directly from
   synced source data — Garmin/Strava activities and health summaries,
   FIT/GPX/TCX import, phone GPS/barometer snapshots. Reproducible from the
   source record: same input, same value. Labelled with its source
   (e.g. `garmin-api`, `strava`, `fit-import`).
3. **AI inference (assumed).** A reasoned guess where no record exists —
   e.g. no track over a pass, but the only sensible road from Denver to
   Leadville crosses Fremont Pass (11,318 ft), so that day's highpoint is
   inferred from the route. Always labelled **assumed**, never presented as
   recorded, and never overwrites a layer 1 or 2 value.

## Rules

- **Assumed vs recorded is visible everywhere the value appears**: chart
  nodes (filled = recorded, half/hollow = assumed, hollow = planned),
  tables, tooltips, CSV/JSON export (a `source`/`provenance` field per
  value, not just per day — sleep altitude and highpoint can differ).
- **Inference prompts for confirmation when it matters.** Instead of
  silently seeding an assumed value, ask: "Did you drive over Fremont Pass
  to get to Leadville?" — ideally with the candidate route on a map
  (Google Maps route) and yes / no / different-route answers.
  - Confirm → value promotes to manual/recorded (layer 1), inference kept
    in history.
  - Reject → inference discarded or replaced by the user's correction;
    do not re-propose the same inference.
  - Ignore → stays assumed, still usable for model curves, still labelled.
- **Conflicts surface, never merge silently.** If sync computes a highpoint
  different from a manual entry, or inference disagrees with either, show
  both with labels and let the user pick. Default display = highest layer.
- **Deterministic beats inference even when inference looks smarter.**
  A synced track's max altitude is the recorded highpoint even if the
  route suggests a higher pass nearby — that discrepancy is a prompt
  ("track max 10,050 ft; route crosses 11,318 ft — did you cross it
  untracked?"), not an edit.
- **Provenance survives sync/export.** Backend rows keep `source` and
  `confirmed_at`; an assumed value synced to another device stays assumed
  until confirmed there or elsewhere.
- **Model inputs disclose their mix.** SA/CA/AA curves computed partly
  from assumed days should be able to say so (e.g. tooltip: "highpoint
  assumed — Fremont Pass route inference, unconfirmed").

## Worked example — Fremont Pass, Dec 12, 2026

- No Garmin/Strava track over the pass; sleep altitude Leadville
  10,152 ft recorded.
- Inference: Denver → Leadville by road crosses Fremont Pass, 11,318 ft →
  assumed highpoint for Dec 12.
- Prompt (future UI): map of CO-91 route + "Did you drive over Fremont
  Pass to get to Leadville?" Confirm promotes to recorded; reject removes
  the assumed highpoint (falls back to sleep altitude / next known value).

## Not yet built

Spec only (Dec 17, 2026). Existing chart already renders half-filled
assumed nodes; confirmation prompt UI, route-map display, and per-value
provenance fields in export/backend are future work. No UI change in this
pass beyond the existing assumed-node label.

## Trip lifecycle (Dec 17, 2026)

Planned trips (Trip Viewer, no date in the name) are immutable originals.
Starting one copies it into a distinct Current Trip (dated name,
`basedOnTripId`); actuals update only that copy, day by day, and curves
recalculate from the copy. Completing it turns the copy into the
Completed trip (dated name), which returns to the Viewer. The Current
Trip never appears in the Viewer, so the same trip is never shown twice
as if planned and current were one record.

## Check-in fields: manual vs synced (Dec 17, 2026)

- Feeling answers — headache, nausea, dizziness, fatigue, sleep quality,
  breathlessness, cough, mood/overall — are **manual only**. No sync source
  supplies them; a merge never touches answers or the note.
- Watch fields (overnight HRV, resting HR, recovery, Training Status/Load,
  Body Battery, stress, rest, Altitude Acclimation, sleep hours/score,
  SpO2 avg) can come from Garmin sync/import. Strava supplies activities
  (highpoint/duration), not these daily health fields.
- Merge rule (`mergeSyncedWatchFields` in checkins.js): empty or previously
  synced fields pre-fill/update from sync; a differing **manual** value
  governs and is reported as a conflict. The app shows a dialogue listing
  each discrepancy (Keep mine / Use synced); choosing synced re-sources
  that field so later syncs update it without prompting. Per-field
  provenance is kept in `fieldSources`.
- This runs today on on-device data (Garmin daily JSON import, Garmin seed);
  account sync still needs the backend, which will feed the same merge.

## Camp / high-point labels (Dec 17, 2026)

- Each day carries separate `campLabel` (sleep place; legacy `label`
  mirrors it) and `highpointLabel`, each with its own source:
  `spreadsheet` = validated from the trip workbook's Sleep/Max location
  columns (Mexico, Peru, Africa explicit max locations, Denali summit
  day), `inferred` = assumed from the altitude sequence / known route
  camps (Denali West Buttress 7,200 / 9,500 / 11,000 / 14,200 / 17,200 ft,
  Africa camp progression), `manual` = typed by the user, `planned` =
  planned itinerary.
- Tooltip and day table show each place on its own Sleep/Highpoint line
  with no provenance tag — "(assumed)" everywhere is noise Mark would
  have to strip; a wrong label he corrects beats tagging (Mark, Dec 17).
  Provenance stays in the data only. Editing a label in Edit Day / Trip Builder re-sources it to
  `manual`. Seed label backfill never overwrites a label already present.
