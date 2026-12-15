// @ts-check
/**
 * @typedef {{available: boolean, ctor: any, reason: string}} BarometerDetection
 * @typedef {{pressureHpa: number, source: string}} PressureReading
 * @typedef {{altitudeM: number|null, altitudeAccuracyM: number|null,
 *   horizontalAccuracyM: number|null, latitude: number, longitude: number,
 *   timestamp: number, source: string, caveat: string}} GpsAltitude
 */
// Phone altimeter: barometer feature-detect + GPS altitude + manual fallback.
// Reality (Dec 2026): Chrome ships NO Barometer/PressureSensor interface — the
// Generic Sensor framework exists (accelerometer/gyro/magnetometer/ambient-light,
// some behind #enable-generic-sensor-extra-classes) but PRESSURE has no platform
// backend in Chromium, so a Samsung S24's barometer is NOT reachable from a PWA.
// We feature-detect anyway (future-proof / other browsers) and fall back gracefully
// to Geolocation altitude, then manual entry. A native wrapper (e.g. Capacitor
// plugin over Android Sensor.TYPE_PRESSURE) is the route to real pressure — GARMIN.md.
// Pressure -> altitude needs a sea-level pressure reference (QNH): weather moves it
// by tens of metres, so calibrate against a known altitude / local QNH that day.

/** ISA barometric formula: altitude (m) from pressure + sea-level reference (hPa). */
/** @param {number} pressureHpa @param {number} [seaLevelHpa]
 *  @returns {number|null} */
export function pressureToAltitudeM(pressureHpa, seaLevelHpa = 1013.25) {
  if (!(pressureHpa > 0) || !(seaLevelHpa > 0)) return null;
  return 44330 * (1 - Math.pow(pressureHpa / seaLevelHpa, 0.1903));
}
/** Inverse: QNH that makes `pressureHpa` read as `altitudeM` (calibration). */
/** @param {number} pressureHpa @param {number|null} altitudeM
 *  @returns {number|null} */
export function seaLevelPressureForAltitude(pressureHpa, altitudeM) {
  if (!(pressureHpa > 0) || altitudeM == null) return null;
  return pressureHpa / Math.pow(1 - altitudeM / 44330, 1 / 0.1903);
}
/** @param {any} [env] @returns {BarometerDetection} */
export function detectBarometer(env = globalThis) {
  const ctor = env.Barometer || env.PressureSensor || null;
  return { available: !!ctor, ctor,
    reason: ctor ? 'Barometer interface present'
      : 'No Barometer/PressureSensor interface in this browser (expected in Chrome — ' +
        'the S24 barometer is not exposed to web pages; use GPS or manual)' };
}
/** One pressure reading if the (currently hypothetical) interface exists. */
/** @param {any} [env] @param {number} [timeoutMs]
 *  @returns {Promise<PressureReading>} */
export function readBarometerOnce(env = globalThis, timeoutMs = 5000) {
  const { available, ctor, reason } = detectBarometer(env);
  if (!available) return Promise.reject(new Error(reason));
  return new Promise((resolve, reject) => {
    let sensor;
    try { sensor = new ctor({ frequency: 1 }); }
    catch (e) { reject(e); return; } // e.g. SecurityError: Permissions Policy
    const timer = setTimeout(() => { try { sensor.stop(); } catch {}
      reject(new Error('Barometer timed out (permission or no hardware)')); }, timeoutMs);
    sensor.addEventListener('reading', () => { clearTimeout(timer);
      const pressureHpa = sensor.pressure ?? sensor.pressureHpa ?? null;
      try { sensor.stop(); } catch {}
      pressureHpa != null ? resolve({ pressureHpa, source: 'phone-barometer' })
        : reject(new Error('Barometer reading had no pressure value')); });
    sensor.addEventListener('error', ev => { clearTimeout(timer);
      reject(ev.error || new Error('Barometer error')); });
    sensor.start();
  });
}
/** GPS altitude via Geolocation. altitude is metres above the WGS84 ellipsoid
 *  (not exactly mean sea level; geoid offset can be tens of metres) and may be
 *  null; altitudeAccuracy is the ~95% vertical accuracy when provided. */
/** @param {Geolocation|undefined} [geolocation]
 *  @param {{timeoutMs?: number}} [opts] @returns {Promise<GpsAltitude>} */
export function readGpsAltitude(geolocation = globalThis.navigator?.geolocation,
                                { timeoutMs = 20000 } = {}) {
  if (!geolocation) return Promise.reject(new Error('Geolocation not available'));
  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(
      pos => resolve({ altitudeM: pos.coords.altitude ?? null,
        altitudeAccuracyM: pos.coords.altitudeAccuracy ?? null,
        horizontalAccuracyM: pos.coords.accuracy ?? null,
        latitude: pos.coords.latitude, longitude: pos.coords.longitude,
        timestamp: pos.timestamp, source: 'phone-gps',
        caveat: 'WGS84 ellipsoid height, not mean sea level; treat as approximate' }),
      err => reject(new Error(`GPS failed: ${err.message || err.code}`)),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 });
  });
}
