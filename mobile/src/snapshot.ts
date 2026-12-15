// Altitude snapshot capture: one GPS fix + a few seconds of barometer,
// then everything stops. Kinds: scheduled-auto (background, GPS-only, at
// morning/midday/evening regardless of check-in), manual-checkin
// (foreground, with the optional feeling check-in), highpoint ("Snapshot
// now" anytime — midday means whenever you're highest). This replaces
// overnight recording for sleep altitude: camp altitude does not change
// while you sleep, so the evening snapshot (morning confirms) costs
// seconds of battery instead of a night of GPS.
import * as Location from 'expo-location';
import { Barometer } from 'expo-sensors';
import { pressureToAltitudeM, STANDARD_QNH_HPA } from './core/altimeter.ts';
import { fuseSnapshot, type AltitudeSnapshot } from './core/track.ts';
import { getSetting } from './db.ts';

const BARO_SAMPLE_MS = 3000;

/** Median of barometer samples over a few seconds; null if unavailable. */
async function samplePressureHpa(): Promise<number | null> {
  const available = await Barometer.isAvailableAsync().catch(() => false);
  if (!available) return null;
  const samples: number[] = [];
  Barometer.setUpdateInterval(250);
  const sub = Barometer.addListener(({ pressure }) => {
    if (pressure > 0) samples.push(pressure);
  });
  await new Promise(r => setTimeout(r, BARO_SAMPLE_MS));
  sub.remove();
  if (!samples.length) return null;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

/** Capture a snapshot now. Requests foreground location if needed (never
 *  background — a snapshot does not need it). Throws a readable message
 *  when permission is denied or no fix arrives; callers fall back to the
 *  planned/track altitude and say so. */
export async function captureAltitudeSnapshot(
  opts: { background?: boolean;
          kind?: 'scheduled-auto' | 'manual-checkin' | 'highpoint' } = {},
): Promise<AltitudeSnapshot> {
  // Background auto-snapshot: never prompt (no UI); needs background
  // permission granted ahead of time, GPS only (barometer is foreground).
  const perm = opts.background
    ? await Location.getBackgroundPermissionsAsync()
    : await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) throw new Error(opts.background
    ? 'Background location permission not granted.' : 'Location permission not granted.');
  const [loc, pressureHpa, storedQnh] = await Promise.all([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    opts.background ? Promise.resolve(null) : samplePressureHpa(),
    getSetting('qnhHpa'),
  ]);
  const qnh = storedQnh ? Number(storedQnh) : STANDARD_QNH_HPA;
  const qnhCalibrated = !!storedQnh && qnh > 800 && qnh < 1100;
  const snap = fuseSnapshot({
    gpsAltM: loc.coords.altitude ?? null,
    baroAltM: pressureHpa != null
      ? pressureToAltitudeM(pressureHpa, qnhCalibrated ? qnh : STANDARD_QNH_HPA)
      : null,
    pressureHpa,
    altAccuracyM: loc.coords.altitudeAccuracy ?? null,
    qnhCalibrated,
  });
  const label = opts.kind === 'highpoint' ? 'highpoint snapshot'
    : (opts.background || opts.kind === 'scheduled-auto') ? 'auto snapshot'
    : 'check-in snapshot';
  return { ...snap, source: snap.source.replace('check-in snapshot', label) };
}
