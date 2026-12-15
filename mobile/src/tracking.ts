// GPS recording: foreground watch + background location task.
// Imported for side effects by App.tsx so the background task is registered
// before the OS can relaunch the app headlessly to deliver locations.
//
// Battery: 30 s / 20 m updates at High accuracy, for the ACTIVITY only
// (day max / gain). Sleep altitude is NOT recorded overnight — camp
// altitude doesn't change while you sleep, so it is captured by the
// evening check-in snapshot (src/snapshot.ts) and confirmed in the
// morning. Stop recording at camp; autoStopSuggestion nudges when the
// phone has been stationary a while.
// Barometer note: expo-sensors only streams while the app is foregrounded,
// so background points carry GPS altitude only; foreground points also carry
// pressure + barometric altitude at the stored QNH calibration.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { getSetting, insertTrackPoint, setSetting } from './db.ts';
import { pressureToAltitudeM, STANDARD_QNH_HPA } from './core/altimeter.ts';
import type { TrackPoint } from './core/track.ts';

export const LOCATION_TASK = 'altitude-background-location';
export const RECORDING_OPTS: Location.LocationOptions = {
  accuracy: Location.Accuracy.High,
  timeInterval: 30000,
  distanceInterval: 20,
};

export function locationToPoint(
  loc: Location.LocationObject, source: string,
  pressureHpa: number | null = null, qnhHpa: number = STANDARD_QNH_HPA,
): TrackPoint {
  return {
    ts: loc.timestamp,
    lat: loc.coords.latitude, lon: loc.coords.longitude,
    gpsAltM: loc.coords.altitude ?? null,
    altAccuracyM: loc.coords.altitudeAccuracy ?? null,
    accuracyM: loc.coords.accuracy ?? null,
    pressureHpa,
    baroAltM: pressureHpa != null ? pressureToAltitudeM(pressureHpa, qnhHpa) : null,
    source,
  };
}

TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error) { console.warn('background location error', error.message); return; }
  const locations = (data as { locations?: Location.LocationObject[] })?.locations ?? [];
  for (const loc of locations) {
    try { await insertTrackPoint(locationToPoint(loc, 'background')); }
    catch (e) { console.warn('track point insert failed', e); }
  }
});

export interface PermissionState { foreground: boolean; background: boolean; canAskAgain: boolean }
export async function permissionState(): Promise<PermissionState> {
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = await Location.getBackgroundPermissionsAsync();
  return { foreground: fg.granted, background: bg.granted, canAskAgain: fg.canAskAgain };
}
/** Foreground first (required), then background ("Allow all the time" on
 *  Android — the OS sends the user to Settings for that choice). */
export async function requestPermissions(): Promise<PermissionState> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.granted) await Location.requestBackgroundPermissionsAsync();
  return permissionState();
}

export async function isRecording(): Promise<boolean> {
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
}
/** Start background recording (foreground-service notification on Android).
 *  Throws with a readable message when permission is missing. */
export async function startRecording(): Promise<void> {
  const perms = await permissionState();
  if (!perms.foreground) throw new Error('Location permission not granted yet.');
  if (!perms.background) {
    throw new Error('Background location ("Allow all the time") is needed so ' +
      'recording continues with the screen off. Grant it, then start again.');
  }
  if (await isRecording()) return;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    ...RECORDING_OPTS,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Altitude recording',
      notificationBody: 'Logging GPS altitude for today\'s max. Stop at camp — sleep altitude comes from your evening check-in.',
      notificationColor: '#0b1d2a',
    },
  });
  await setSetting('recordingSince', String(Date.now()));
}
export async function stopRecording(): Promise<void> {
  if (await isRecording()) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  await setSetting('recordingSince', '');
}
export async function recordingSince(): Promise<number | null> {
  const v = await getSetting('recordingSince');
  return v ? Number(v) : null;
}
