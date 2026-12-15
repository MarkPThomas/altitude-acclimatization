// @ts-check
/**
 * @typedef {[number, number, number, number, number, number]} TauBand
 *   [altMin, altMax, tau1Min, tau1Max, tau2Min, tau2Max] (feet / days)
 * @typedef {{deltaCA_ft: number, cClimb_ft: number, kClimb_ft: number,
 *   hIgnore_ft: number, lambda: number, g_ft: number, t0_ft: number,
 *   rMax_ftPerDay: number, k_ft: number, alpha1: number, omega1: number,
 *   tauBands: number[][], correctedDecay: boolean}} ModelParams
 * @typedef {{sleepFt: number, maxFt?: number, exertion?: number,
 *   hours?: number}} ModelDay
 * @typedef {{day: number, sleepFt: number, daysAtCurrent: number,
 *   maxFt: number, exertion: number, hours: number, durationFactor: number,
 *   deltaH_ft: number, saFt: number, caFt: number, dAA_ft: number,
 *   dAASleep_ft: number, dAAClimb_ft: number, adSleep_ft: number,
 *   adClimb_ft: number, aaEffectiveFt: number, effectiveDecayFt: number,
 *   acuteFt: number, acuteDecayFt: number, retainedFt: number,
 *   retainedDecayFt: number, wAcute: number, wRetained: number,
 *   tau1: number, tau2: number, correctedDecay: boolean}} ModelRow
 * @typedef {'unknown'|'suspect'|'good'} PiQuality
 * @typedef {'conservative'|'standard'} GuidanceMode
 */
// Pure acclimatization model extracted from the South America trip workbook.
// See MODEL.md for provenance, equations, and the EXP(-B/tau) correction flag.
/** @type {Readonly<ModelParams>} */
export const DEFAULT_PARAMS = Object.freeze({
  deltaCA_ft: 4000,      // R2  CA = SA + deltaCA
  cClimb_ft: 750,        // R3  C_climb
  kClimb_ft: 5000,       // R4  k_climb
  hIgnore_ft: 2000,      // R5  h_ignore (only used for delta-h display col G)
  lambda: 0.5,           // R6  lambda: AA_eff = retained + lambda*(acute-retained)
  g_ft: 10000,           // R7  compressor constant g
  t0_ft: 10000,          // R8  To, initial max sleeping height
  rMax_ftPerDay: 1000,   // R9  Rmax (= standard delta-sleep X4)
  k_ft: 2000,            // R10 k
  alpha1: 0.55,          // X13 acute share of delta-AA; alpha2 = 1-alpha1
  omega1: 0.4,           // X14 climb-high weighting (defined in sheet, unused by Itinerary-g formulas)
  // tau bands: [altMin, altMax, tau1Min, tau1Max, tau2Min, tau2Max]  (U17:Z19)
  tauBands: [[0,8000,5,7,40,60],[8000,12000,7,9,60,70],[12000,16000,9,11,70,80]],
  correctedDecay: true,  // DEFAULT CORRECTED: exp(-1/tau) per day-step. false = legacy sheet exp(-B/tau).
});
/** @type {(ft: number) => number} */
export const ftToM = ft => ft * 0.3048;
/** @type {(m: number) => number} */
export const mToFt = m => m / 0.3048;
/** @param {number} altFt @param {ModelParams} [p]
 *  @returns {{tau1: number, tau2: number}} */
export function tauAt(altFt, p = DEFAULT_PARAMS) {
  for (const [lo, hi, t1lo, t1hi, t2lo, t2hi] of p.tauBands) {
    if (altFt <= hi) { const f = (altFt - lo) / (hi - lo);
      return { tau1: t1lo + (t1hi - t1lo) * f, tau2: t2lo + (t2hi - t2lo) * f }; }
  }
  const last = p.tauBands[p.tauBands.length - 1];
  return { tau1: last[3], tau2: last[5] }; // sheet: above 16000 ft, clamp to band max
}
/** @type {(aaEffFt: number, p?: ModelParams) => number} */
export const sleepingAllowance = (aaEffFt, p = DEFAULT_PARAMS) =>
  p.t0_ft + p.g_ft * Math.log(1 + aaEffFt / p.g_ft);          // J: SA = To + g*LN(1+Q/g)
/** @type {(aaEffFt: number, p?: ModelParams) => number} */
export const climbAllowance = (aaEffFt, p = DEFAULT_PARAMS) =>
  sleepingAllowance(aaEffFt, p) + p.deltaCA_ft;               // K: CA = SA + deltaCA
/** @param {number|string|null|undefined} pi @returns {PiQuality} */
export function piQuality(pi) {
  if (pi == null || pi === '' || Number.isNaN(Number(pi))) return 'unknown';
  return Number(pi) < 3 ? 'suspect' : 'good'; // task rule: PI < 3% suspect (low-PI underreads SpO2)
}
/** One row per day, sheet order. Returns one object per day with every
 *  sheet column (A..Z names in MODEL.md).
 *  @param {ModelDay[]} days @param {Partial<ModelParams>} [params]
 *  @returns {ModelRow[]} */
export function simulate(days, params = {}) {
  const p = { ...DEFAULT_PARAMS, ...params };
  const out = []; let prev = null, daysAtCurrent = 0, prevSleep = null;
  days.forEach((d, i) => {
    const A = Number(d.sleepFt), C = Number(d.maxFt ?? d.sleepFt);
    const X = Number(d.exertion ?? 1), t = Number(d.hours ?? 8);
    daysAtCurrent = (prevSleep !== null && A === prevSleep) ? daysAtCurrent + 1 : 1; // B
    prevSleep = A;
    const { tau1, tau2 } = tauAt(A, p);                        // Y, Z
    const step = p.correctedDecay ? 1 : daysAtCurrent;         // *** correction flag ***
    const wAcute = Math.exp(-step / tau1), wRetained = Math.exp(-step / tau2); // W, X cols
    let T, V;                                                  // acute_decay, retained_decay
    if (!prev) { T = A; V = A; }
    else { T = prev.acuteFt * wAcute + A * (1 - wAcute);
           V = prev.retainedFt * wRetained + A * (1 - wRetained); }
    const R = !prev ? A : V + p.lambda * (T - V);              // effective_decay
    const adSleep = A - R;                                     // O
    const adClimb = Math.max(0, C - R);                        // P
    const D = Math.min(1, t / 8);                              // F duration factor
    const dSleep = adSleep <= 0 ? 0 : p.rMax_ftPerDay * (adSleep / (adSleep + p.k_ft)); // M
    const dClimb = p.cClimb_ft * (adClimb / (adClimb + p.kClimb_ft)) * X * D;            // N
    const dAA = dSleep + dClimb;                               // L
    const S = T + p.alpha1 * dAA;                              // acute
    const U = V + (1 - p.alpha1) * dAA;                        // retained
    const Q = !prev ? A : U + p.lambda * (S - U);              // AA_effective
    const row = { day: i + 1, sleepFt: A, daysAtCurrent, maxFt: C, exertion: X, hours: t,
      durationFactor: D, deltaH_ft: Math.max(0, C - A - p.hIgnore_ft),
      saFt: sleepingAllowance(Q, p), caFt: climbAllowance(Q, p),
      dAA_ft: dAA, dAASleep_ft: dSleep, dAAClimb_ft: dClimb,
      adSleep_ft: adSleep, adClimb_ft: adClimb, aaEffectiveFt: Q, effectiveDecayFt: R,
      acuteFt: S, acuteDecayFt: T, retainedFt: U, retainedDecayFt: V,
      wAcute, wRetained, tau1, tau2, correctedDecay: p.correctedDecay };
    out.push(row); prev = row;
  });
  return out;
}
// Guidance tables (Formulas tab Steps 2-3; Itinerary-g T2:X10)
export const GUIDANCE = Object.freeze({
  dmBands: [ // [aaMin, aaMax, conservativeDelta, standardDelta]
    [0,10000,4000,7000],[10000,15000,3000,5000],[15000,18000,2000,3000],[18000,30000,1000,2000]],
  conservative: { firstSleepFt: 9000, deltaSleepFt: 500, holdEveryFt: 2000 },
  standard:     { firstSleepFt: 10000, deltaSleepFt: 1000, holdEveryFt: 3000 },
});
/** @param {number} aaFt @param {GuidanceMode} [mode] @returns {number} */
export function daytimeMaxCeiling(aaFt, mode = 'standard') {
  const band = [...GUIDANCE.dmBands].reverse().find(b => aaFt >= b[0]) ?? GUIDANCE.dmBands[0];
  const floor = mode === 'conservative' ? 11000 : 14000;
  return Math.max(floor, aaFt + band[mode === 'conservative' ? 2 : 3]);
}
/** @param {number} currentSleepFt @param {GuidanceMode} [mode]
 *  @returns {number} */
export function nextSleepCeiling(currentSleepFt, mode = 'standard') {
  const g = GUIDANCE[mode], daysAtRate = g.holdEveryFt / g.deltaSleepFt;
  const withHold = g.holdEveryFt / (daysAtRate + 1); // conservative 400, standard 750 ft/day
  return Math.max(mode === 'conservative' ? 10000 : g.firstSleepFt, currentSleepFt + withHold);
}
