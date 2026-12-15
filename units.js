// Unit systems: display/input only. Canonical storage is unchanged —
// altitudes/elevations in feet (*Ft fields), Garmin gain/profile in metres
// (gainM/eleM), temperatures in °C and distances in km if/when stored.
// Seed data and exports therefore never change with the toggle.
export const UNIT_SYSTEMS = ['imperial', 'si'];
export const FT_PER_M = 1 / 0.3048;
export const M_PER_FT = 0.3048;
export const KM_PER_MI = 1.609344;

export const normalizeUnitSystem = v => (v === 'si' ? 'si' : 'imperial');
export const toggleUnitSystem = v => (normalizeUnitSystem(v) === 'si' ? 'imperial' : 'si');

export const ftToM = ft => (ft == null ? null : ft * M_PER_FT);
export const mToFt = m => (m == null ? null : m * FT_PER_M);
export const miToKm = mi => (mi == null ? null : mi * KM_PER_MI);
export const kmToMi = km => (km == null ? null : km / KM_PER_MI);
export const cToF = c => (c == null ? null : c * 9 / 5 + 32);
export const fToC = f => (f == null ? null : (f - 32) * 5 / 9);

export function unitLabels(system) {
  return normalizeUnitSystem(system) === 'si'
    ? { altitude: 'm', distance: 'km', temperature: '°C', system: 'SI' }
    : { altitude: 'ft', distance: 'mi', temperature: '°F', system: 'Imperial' };
}

const fmtNum = (v, digits = 0) => v == null || !Number.isFinite(Number(v)) ? '–'
  : Number(v).toLocaleString('en-US',
      { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Altitude/elevation/gain stored in feet -> display string in chosen system. */
export function formatAltitudeFt(ft, system, { digits = 0, unit = true } = {}) {
  if (ft == null || !Number.isFinite(Number(ft))) return '–';
  const si = normalizeUnitSystem(system) === 'si';
  const v = si ? ftToM(Number(ft)) : Number(ft);
  return fmtNum(v, digits) + (unit ? ` ${si ? 'm' : 'ft'}` : '');
}
/** Gain/elevation stored in metres (Garmin) -> display string. */
export function formatAltitudeM(m, system, opts = {}) {
  return m == null ? '–' : formatAltitudeFt(mToFt(Number(m)), system, opts);
}
/** Sleep/max pair stored in feet, e.g. "10,152/10,152 ft" or "3,094/3,094 m". */
export function formatAltitudePairFt(aFt, bFt, system) {
  const si = normalizeUnitSystem(system) === 'si';
  const one = v => v == null ? '–' : fmtNum(si ? ftToM(Number(v)) : Number(v));
  return `${one(aFt)}/${one(bFt)} ${si ? 'm' : 'ft'}`;
}
/** Chart axis tick for an altitude in feet: "10k ft" / "3.0k m". */
export function formatAltitudeAxisFt(ft, system) {
  const si = normalizeUnitSystem(system) === 'si';
  const v = si ? ftToM(Number(ft)) : Number(ft);
  const k = v / 1000;
  return `${Number.isInteger(k) ? k : k.toFixed(1)}k ${si ? 'm' : 'ft'}`;
}
/** Distance stored in km -> "12.3 km" / "7.6 mi". */
export function formatDistanceKm(km, system, { digits = 1 } = {}) {
  if (km == null || !Number.isFinite(Number(km))) return '–';
  const si = normalizeUnitSystem(system) === 'si';
  return fmtNum(si ? Number(km) : kmToMi(Number(km)), digits) + ` ${si ? 'km' : 'mi'}`;
}
/** Temperature stored in °C -> "5°C" / "41°F". */
export function formatTempC(c, system, { digits = 0 } = {}) {
  if (c == null || !Number.isFinite(Number(c))) return '–';
  const si = normalizeUnitSystem(system) === 'si';
  return fmtNum(si ? Number(c) : cToF(Number(c)), digits) + (si ? '°C' : '°F');
}

// --- Form input conversion (input shows chosen unit, storage stays feet) ---
/** Canonical feet -> value to put in an altitude input in chosen system. */
export function ftToAltitudeInput(ft, system) {
  if (ft == null || ft === '' || !Number.isFinite(Number(ft))) return '';
  return Math.round(normalizeUnitSystem(system) === 'si' ? ftToM(Number(ft)) : Number(ft));
}
/** Altitude input value (chosen system) -> canonical feet (rounded), or null. */
export function altitudeInputToFt(value, system) {
  if (value === '' || value == null || !Number.isFinite(Number(value))) return null;
  return Math.round(normalizeUnitSystem(system) === 'si' ? mToFt(Number(value)) : Number(value));
}
/** Re-express an input value when toggling systems, so it isn't reinterpreted. */
export function convertAltitudeInput(value, fromSystem, toSystem) {
  if (value === '' || value == null) return '';
  return ftToAltitudeInput(altitudeInputToFt(value, fromSystem), toSystem);
}
