// Unit systems — TypeScript port of ../../units.js. Display/input only.
// Canonical storage is unchanged: altitudes in feet (*Ft fields), track/GPS/
// barometer altitudes in metres, temperatures in °C, distances in km.
// Seed data and exports therefore never change with the toggle.
export type UnitSystem = 'imperial' | 'si';
export const UNIT_SYSTEMS: UnitSystem[] = ['imperial', 'si'];
export const FT_PER_M = 1 / 0.3048;
export const M_PER_FT = 0.3048;
export const KM_PER_MI = 1.609344;

export const normalizeUnitSystem = (v: unknown): UnitSystem => (v === 'si' ? 'si' : 'imperial');
export const toggleUnitSystem = (v: unknown): UnitSystem =>
  (normalizeUnitSystem(v) === 'si' ? 'imperial' : 'si');

type Num = number | null | undefined;
export const ftToM = (ft: Num): number | null => (ft == null ? null : ft * M_PER_FT);
export const mToFt = (m: Num): number | null => (m == null ? null : m * FT_PER_M);
export const miToKm = (mi: Num): number | null => (mi == null ? null : mi * KM_PER_MI);
export const kmToMi = (km: Num): number | null => (km == null ? null : km / KM_PER_MI);
export const cToF = (c: Num): number | null => (c == null ? null : c * 9 / 5 + 32);
export const fToC = (f: Num): number | null => (f == null ? null : (f - 32) * 5 / 9);

export function unitLabels(system: unknown) {
  return normalizeUnitSystem(system) === 'si'
    ? { altitude: 'm', distance: 'km', temperature: '°C', system: 'SI' }
    : { altitude: 'ft', distance: 'mi', temperature: '°F', system: 'Imperial' };
}

const fmtNum = (v: Num, digits = 0): string =>
  v == null || !Number.isFinite(Number(v)) ? '–'
    : Number(v).toLocaleString('en-US',
      { minimumFractionDigits: digits, maximumFractionDigits: digits });

export interface FormatOpts { digits?: number; unit?: boolean }
/** Altitude/elevation/gain stored in feet -> display string in chosen system. */
export function formatAltitudeFt(ft: Num, system: unknown, { digits = 0, unit = true }: FormatOpts = {}): string {
  if (ft == null || !Number.isFinite(Number(ft))) return '–';
  const si = normalizeUnitSystem(system) === 'si';
  const v = si ? ftToM(Number(ft)) : Number(ft);
  return fmtNum(v, digits) + (unit ? ` ${si ? 'm' : 'ft'}` : '');
}
/** Altitude stored in metres (GPS/barometer/Garmin) -> display string. */
export function formatAltitudeM(m: Num, system: unknown, opts: FormatOpts = {}): string {
  return m == null ? '–' : formatAltitudeFt(mToFt(Number(m)), system, opts);
}
/** Sleep/max pair stored in feet, e.g. "10,152/10,152 ft" or "3,094/3,094 m". */
export function formatAltitudePairFt(aFt: Num, bFt: Num, system: unknown): string {
  const si = normalizeUnitSystem(system) === 'si';
  const one = (v: Num) => v == null ? '–' : fmtNum(si ? ftToM(Number(v)) : Number(v));
  return `${one(aFt)}/${one(bFt)} ${si ? 'm' : 'ft'}`;
}
/** Chart axis tick for an altitude in feet: "10k ft" / "3.0k m". */
export function formatAltitudeAxisFt(ft: number, system: unknown): string {
  const si = normalizeUnitSystem(system) === 'si';
  const v = si ? (ftToM(Number(ft)) ?? 0) : Number(ft);
  const k = v / 1000;
  return `${Number.isInteger(k) ? k : k.toFixed(1)}k ${si ? 'm' : 'ft'}`;
}
/** Distance stored in km -> "12.3 km" / "7.6 mi". */
export function formatDistanceKm(km: Num, system: unknown, { digits = 1 }: { digits?: number } = {}): string {
  if (km == null || !Number.isFinite(Number(km))) return '–';
  const si = normalizeUnitSystem(system) === 'si';
  return fmtNum(si ? Number(km) : kmToMi(Number(km)), digits) + ` ${si ? 'km' : 'mi'}`;
}
/** Temperature stored in °C -> "5°C" / "41°F". */
export function formatTempC(c: Num, system: unknown, { digits = 0 }: { digits?: number } = {}): string {
  if (c == null || !Number.isFinite(Number(c))) return '–';
  const si = normalizeUnitSystem(system) === 'si';
  return fmtNum(si ? Number(c) : cToF(Number(c)), digits) + (si ? '°C' : '°F');
}

// --- Form input conversion (input shows chosen unit, storage stays feet) ---
/** Canonical feet -> value to put in an altitude input in chosen system. */
export function ftToAltitudeInput(ft: Num | '', system: unknown): number | '' {
  if (ft == null || ft === '' || !Number.isFinite(Number(ft))) return '';
  return Math.round(normalizeUnitSystem(system) === 'si' ? (ftToM(Number(ft)) ?? 0) : Number(ft));
}
/** Altitude input value (chosen system) -> canonical feet (rounded), or null. */
export function altitudeInputToFt(value: Num | '', system: unknown): number | null {
  if (value === '' || value == null || !Number.isFinite(Number(value))) return null;
  return Math.round(normalizeUnitSystem(system) === 'si' ? (mToFt(Number(value)) ?? 0) : Number(value));
}
/** Re-express an input value when toggling systems, so it isn't reinterpreted. */
export function convertAltitudeInput(value: Num | '', fromSystem: unknown, toSystem: unknown): number | '' {
  if (value === '' || value == null) return '';
  return ftToAltitudeInput(altitudeInputToFt(value, fromSystem), toSystem);
}
