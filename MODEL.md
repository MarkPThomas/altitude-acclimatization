# Model extraction — altitude / acclimatization

Source: trip workbook `134h41DO_PfDlKz1JagB8_wItw0srHSNwbrOdoDp91-A` ("S America Trip"),
tab gid `135378648` = **"Copy of Itinerary-g-Comparisons"**, extracted 2026-12-14 via
Sheets API (`spreadsheets get`, `includeGridData`/field mask for formulas + formatted values).

## Provenance finding (important)

The gid-135378648 tab itself contains almost no cells (only `A32="Check:"`,
`A33="3. Min critical Ecuador Pks"`) — it is a **chart tab**. Its 3 "AA_effective (ft)"
area charts plot series from `Itinerary-g` (gid 1906491230), `Itinerary-g_noCO`
(gid 982149055), and `Copy of Itinerary-g` (gid 1065251348): columns Q (AA_effective),
A (sleep altitude), J (SA), C (h_max), K (CA), rows 21–72. The model below is therefore
extracted from `Itinerary-g` (parameters identical in `Itinerary-g_noCO` and
`Itinerary-g Long`), cross-checked against the older `Formulas` tab for the
daytime-max / next-sleep guidance tables (Step 2/3), which `Itinerary-g` only partially repeats.

## ⚠️ Outstanding correction: EXP(-B/τ) → EXP(-1/τ)

Sheet columns W/X compute the per-row decay weight as `EXP(-$B/$Y)` / `EXP(-$B/$Z)`,
where **B = days at current sleep altitude** (1, 2, 3, … on repeat nights). Applied
recursively every row, the cumulative decay over B repeat nights is
`exp(-(1+2+…+B)/τ) = exp(-B(B+1)/2τ)` — super-exponential, almost certainly unintended.
The intended per-day step is **`EXP(-1/τ)`**, cumulative `exp(-B/τ)`.

**Choice made here:** `model.js` implements the corrected form **by default**
(`correctedDecay: true`), with the legacy sheet form behind the flag
(`correctedDecay: false`, UI checkbox in the app) so sheet outputs remain reproducible
and the two curves can be compared. Effect direction: on ascent the legacy form pulls
acute/retained state toward sleep altitude ever faster on repeat nights, so legacy
AA_effective rises *faster* than corrected (see sample table). Mark to confirm the
correction before treating either as canonical; the workbook itself was **not** edited.

## Parameters (Itinerary-g, cells Q2:R10, X13:X14, U17:Z19)

| Symbol | Cell | Value | Meaning |
|---|---|---|---|
| ΔCA | R2 | 4000 ft | CA = SA + ΔCA |
| C_climb | R3 | 750 ft | max climb-high gain scale |
| k_climb | R4 | 5000 ft | climb saturation constant |
| h_ignore | R5 | 2000 ft | only in Δh display col G |
| λ | R6 | 0.5 | AA_eff = retained + λ·(acute − retained) |
| g | R7 | 10000 ft | SA compressor constant |
| To | R8 | 10000 ft | initial max sleeping height |
| Rmax | R9 (=X4) | 1000 ft/day | sleep-gain scale (standard Δsleep) |
| k | R10 | 2000 ft | sleep saturation constant |
| α1 / α2 | X13 / Z13 | 0.55 / 0.45 | acute / retained share of ΔAA |
| ω1 / ω2 | X14 / Z14 | 0.4 / 0.6 | climb-high weighting — **defined but unused** by Itinerary-g formulas |

τ bands (piecewise-linear in sleep altitude A, clamped above 16000 ft):

| A (ft) | τ1 acute (days) | τ2 retained (days) |
|---|---|---|
| 0–8000 | 5 → 7 | 40 → 60 |
| 8000–12000 | 7 → 9 | 60 → 70 |
| 12000–16000 | 9 → 11 | 70 → 80 |
| >16000 | 11 | 80 |

Note: the older `Formulas` tab carries different τ bands (τ1 3–7/7–11/11–14,
τ2 30–40/40–50/50–60) and weights (0.75/0.25) — treated as superseded; flag for Mark.

## Equations (one row = one day; columns A–Z)

Inputs: `A`=H_sleep ft, `C`=h_max ft, `D`=X exertion factor, `E`=t hours.
`B` = days at current A (`=IF(A=A_prev,B_prev,0)+1`); `F`=D-factor `=MIN(1,E/8)`;
`G`=Δh `=MAX(0,C−A−h_ignore)` (display only).

```
τ1, τ2      = piecewise-linear(A)                       [Y, Z]
w1 = EXP(-s/τ1),  w2 = EXP(-s/τ2)                       [W, X]  s = B (legacy) or 1 (corrected)
T (acute_decay)    = S_prev·w1 + A·(1−w1)               [first row: T = A]
V (retained_decay) = U_prev·w2 + A·(1−w2)               [first row: V = A]
R (effective_decay)= V + λ·(T − V)                      [first row: R = A]
O AD_sleep = A − R ;  P AD_climb = MAX(0, C − R)
M ΔAA_sleep = 0 if O≤0 else Rmax · O/(O+k)
N ΔAA_climb = C_climb · P/(P+k_climb) · D · F
L ΔAA = M + N
S acute    = T + α1·L ;  U retained = V + α2·L
Q AA_effective = U + λ·(S − U)                          [first row: Q = A]
J SA = To + g·LN(1 + Q/g) ;  K CA = J + ΔCA
H/I (from row 26): actual avg sleep-ascent and AA-gain rates since row 25 — display only, not modeled.
```

Definitions from sheet header: AD = acclimatization deficit ((−) more acclimatized than
today's camp, (+) body needs to catch up); AA = acclimatization altitude; DM = daytime
maximum; SA = sleeping allowance (max sleeping height assumed reasonable).

Guidance tables (`Formulas` Steps 2–3; `Itinerary-g` T2:X10) implemented as
`daytimeMaxCeiling` / `nextSleepCeiling`: DM ceiling = max(floor, AA + Δmax band),
Δmax conservative/standard = 4000/7000 (AA<10k), 3000/5000 (10–15k), 2000/3000 (15–18k),
1000/2000 (>18k), floors 11000/14000 ft. Next sleep: first sleep 9000/10000 ft,
Δsleep 500/1000 ft with a hold night every 2000/3000 ft ⇒ effective 400/750 ft/day.
Use Conservative when: sleep >15k ft, sensitive individuals, prior AMS, rapid ascent
from sea level, poor sleep, illness/fatigue, very high DM.

## Sample computed values (test fixtures)

Sheet rows 23–26 inputs: sleep 0, 10152, 10152, 10152 ft; h_max 10152 ft; X=1, t=8.
Legacy mode reproduces the sheet's formatted values exactly (asserted in tests, ±2 ft):

| Day | AA_eff legacy | SA legacy | ΔAA legacy | w1 legacy | AA_eff corrected | SA corrected |
|---|---|---|---|---|---|---|
| 1 | 0 | 10000 | 503 | 0.819 | 0 | 10000 |
| 2 | 1556 | 11446 | 1309 | 0.884 | 1556 | 11446 |
| 3 | 3194 | 12772 | 1243 | 0.781 | 2724 | 12409 |
| 4 | 4822 | 13935 | 1153 | 0.690 | 3767 | 13197 |

(τ1=8.076 d, τ2=65.38 d at 10152 ft; day 2 acute=2147, retained=966 ft legacy=corrected
since B=1.) Corrected values computed by `model.js`, not from the sheet.

## Chart → source map for gid 135378648 (re-verified 2026-12-14, Mark's re-sent URL)

Tab **"Copy of Itinerary-g-Comparisons"** (gid 135378648) is chart-only: its only
cells are `A32="Check:"` and `A33="3. Min critical Ecuador Pks"` (both plain text,
no formulas anywhere on the tab). It holds exactly **3 charts**, all titled
"AA_effective (ft)" (area, headerCount 2), each with the same 5 series from a
different source tab. Ranges below are 1-based inclusive (API startRowIndex 20 /
endRowIndex 72 = rows 21–72; row 21–22 are the two header rows, data rows 23+;
ranges run past the last data row into blanks, and the SA series runs to row 94):

| Chart (chartId) | Source tab (gid) | Series (column, range) |
|---|---|---|
| 522847059 | Itinerary-g (1906491230) | Q Effective/AA_effective Q21:Q72 · A H_sleep A21:A72 · J SA J21:J94 · C h_max C21:C72 · K CA K21:K72 |
| 46771871 | Itinerary-g_noCO (982149055) | Q Q21:Q72 · A A21:A72 · J J21:J94 · C C21:C72 · K K21:K72 (same columns) |
| 1937502333 | Copy of Itinerary-g (1065251348) | Q Q21:Q72 · A A21:A72 · J J21:J94 · C C21:C72 · K K21:K72 (same columns) |

**Coverage check:** every charted series is one of A/C/J/K/Q, all produced by the
model extracted above — no series traces to an unextracted tab. The three source
tabs were diffed cell-by-cell (2026-12-14): **identical parameters** (Q2:R10,
α/ω, τ bands) and **identical formulas** (rows 23–26 spot-checked in full,
including `EXP(-$B/$Y)` legacy decay in all three). They differ only in inputs:
- `Itinerary-g_noCO` = no Colorado pre-acclimatization: rows 23–30 sleep/max
  zeroed (vs 10,152 ft Leadville week in Itinerary-g), same itinerary from row 31.
- `Copy of Itinerary-g` = Itinerary-g with two updated peak maxes: row 33
  h_max 13,875 → 15,459 ft and row 34 15,702 → 15,708 ft; downstream AA/SA/CA
  differ by only ~2–20 ft.
So the Comparisons tab is a 3-way scenario overlay (with-CO / without-CO /
updated-peaks), fully covered by the single extracted model + different inputs.
Note the identical twin tab `Itinerary-g-Comparisons` (gid 580757875) carries the
same 3 charts/sources; gid 135378648 is its copy. Workbook not edited.

## Articles (Mark's two drafts) — intent & terminology alignment

Found: project note `second-brain-work/acclimatization-app/Acclimatization-Model-Article.md`
plus the two Nov 18, 2026 ChatGPT-export companions it points to —
`ChatGPT-2026-11-18-acclimatization-model-story.md` (narrative/process) and
`...-technical.md` (spec F-01–F-10). Concepts, in the articles' terms, all already
in `model.js`: transparent engineering approximation for **comparing exposure
histories**, not a clinical/safety predictor; planning rate (750/400 ft/day
averages) kept separate from `Rmax`; saturating sleep gain; separate climb-high
stimulus (max/exertion/duration, D capped at 8 h); acute (τ1 5–11 d) + retained
(τ2 40–80 d) memory with E = R + λ(A−R), λ=0.5; gain split α 55/45; SA/CA log
allowances (not safe thresholds); parameters are chosen, not measured constants;
ω and h_ignore/Δh are **not** in the active chain (technical draft says omit —
app keeps ω only as a documented unused param); the EXP(-B/τ)→EXP(-1/τ)
recurrence correction is structural and the workbook is still uncorrected.
Scenario logic per article: Denali = positive monotonic case (sleep plateau
~17,000 ft); Peru = higher-altitude extension (slept ~18,000 ft); Mexico/Pico de
Orizaba motivated climb-high; California 14ers = repeated-weekend memory check
(qualitative, informed development — not independent validation); South America
`Itinerary-g Long` = non-monotonic full-chain test. Prior-trip profiles seeded in
`trips-seed.json` come from the workbook tabs (Denali-g, Peru-g, Mexico-g,
CA14ers-g, Africa-g) with source labels; article/sheet give no dates for them,
so dates are left blank — nothing invented. Africa-g is sheet-only (not in the
articles) and labelled as such.

## Planned-trip seeding discrepancy (Dec 14, 2026 pull)

`trips-seed.json` planned days (Dec 11, 2026–Jan 24, 2027, 45 days) come from the
human **Itinerary** tab (end-location elevation = sleep, Max Elevation = max;
Jan 8–10 max from cache/climb-high subrows 16,580/18,242/19,685 ft), because it
matches the confirmed bookings. **`Itinerary-g Long` disagrees on several days**
(each seeded day also carries `modelLongSleepFt/modelLongMaxFt`): e.g. Dec 18–19
max 12,900/15,681 (Itinerary) vs 9,184/9,184 (Long — no TelefériQo/Rucu),
Dec 24 sleep 8,307 vs 9,260, Dec 29–30 sleep 7,218 vs 10,168, Jan 4 max
20,548 vs 20,702, Jan 17–19 Santiago bus timing differs. Mark to confirm which
tab is canonical; app does not silently merge them.

## Feeling check-ins (cross-reference schema, Dec 14, 2026)

Check-ins (`checkins.js`) are observations alongside the model, **not inputs to
its equations**. Record: `{date 'YYYY-MM-DD' (local), context
morning|midday|evening, timestamp, answers{item:1–5}, composite, altitudeFt,
altitudeSource, tripId, note}`. Every item runs **1 = none/best → 5 = worst**
(headache, nausea/appetite, dizziness, fatigue, breathlessness at rest, cough,
mood/overall; sleep quality morning-only; exertion evening-only). Composite =
mean of answered items excluding exertion, so 1.0–5.0, comparable across
contexts despite different item counts. Join keys: `date`+`context` ↔ SpO2
entries (timestamp date, `contextCategory`) and `date` ↔ trip day / model row
(AA_effective planned and actual-merged) — `overlayByDate()` in checkins.js is
that join; the trip chart plots composite vs SpO2 vs AA merged. Later analysis
(e.g. composite vs AD_sleep, lagged SpO2) should use these keys rather than
re-deriving dates. Equal item weighting is a placeholder, not a validated
score (cf. Lake Louise); symptoms override model/SpO2 numbers.
