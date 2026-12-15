// Pressure <-> altitude math — port of ../../altimeter.js (the pure part).
// On the S24 the barometer is real hardware reachable via expo-sensors
// Barometer (unlike Chrome, which exposes no pressure sensor to PWAs).
// Pressure -> altitude needs a sea-level reference (QNH): weather moves it
// by tens of metres, so calibrate against a known/GPS altitude that day.
/** ISA barometric formula: altitude (m) from pressure + sea-level reference (hPa). */
export function pressureToAltitudeM(
  pressureHpa: number | null | undefined, seaLevelHpa = 1013.25,
): number | null {
  if (!(pressureHpa != null && pressureHpa > 0) || !(seaLevelHpa > 0)) return null;
  return 44330 * (1 - Math.pow(pressureHpa / seaLevelHpa, 0.1903));
}
/** Inverse: QNH that makes `pressureHpa` read as `altitudeM` (calibration). */
export function seaLevelPressureForAltitude(
  pressureHpa: number | null | undefined, altitudeM: number | null | undefined,
): number | null {
  if (!(pressureHpa != null && pressureHpa > 0) || altitudeM == null) return null;
  return pressureHpa / Math.pow(1 - altitudeM / 44330, 1 / 0.1903);
}
export const STANDARD_QNH_HPA = 1013.25;
