// Scheduled auto-snapshots: the battery-first alternative to recording.
// At each scheduled time (morning/midday/evening) a snapshot is captured
// automatically REGARDLESS of any feeling check-in, stored with its
// timestamp, and only then a notification prompts for the optional
// check-in (tap opens Today at that context; ignoring it loses nothing).
// A manual snapshot before the scheduled time — check-in snapshot, or a
// flexible "Snapshot now" highpoint snapshot for midday — satisfies the
// context: no auto duplicate, no notification. A manual check-in without
// a snapshot does not satisfy it (altitude at a timestamp is the point),
// and the auto snapshot then merges in without touching the answers.
// Honest limits: the periodic background task is OS-scheduled (~15 min
// minimum interval, not exact) and Android may defer it (Doze/battery
// optimization), so capture can land minutes after the scheduled time —
// the real timestamp is stored. Background capture is GPS-only
// (barometer streams foreground-only) and needs background location
// permission; without it, a one-time notification asks Mark to open the
// check-in and capture in the foreground. Always-on by default; Settings
// can turn it off.
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import {
  autoSnapshotsDue, shouldPromptCheckin, type CheckinContext,
} from './core/checkins.ts';
import {
  applyCheckinSleepAltitude, deriveActualDayFromTrack, getCheckin,
  getSetting, listCheckins, listSnapshots, saveSnapshot, setSetting,
} from './db.ts';
import {
  notifySnapshotCaptured, notifySnapshotFailed, promptTimes,
} from './notifications.ts';
import { captureAltitudeSnapshot } from './snapshot.ts';

export const AUTO_SNAPSHOT_TASK = 'altitude-auto-snapshot';

export interface CapturedSnapshot {
  context: CheckinContext; date: string; timestamp: string;
  altitudeFt: number | null;
}

/** Capture auto snapshots for any due contexts right now, then notify for
 *  the optional check-in (unless already answered). Returns what was
 *  captured (empty when manual snapshots covered everything or the
 *  feature is toggled off). */
export async function runAutoSnapshots(now = new Date()): Promise<CapturedSnapshot[]> {
  if ((await getSetting('autoSnapshots')) === 'off') return [];
  const due = autoSnapshotsDue({
    now, checkins: await listCheckins(500), snapshots: await listSnapshots(500),
    promptTimes: await promptTimes(),
  });
  const captured: CapturedSnapshot[] = [];
  for (const { context, date } of due) {
    try {
      const snap = await captureAltitudeSnapshot(
        { background: true, kind: 'scheduled-auto' });
      if (snap.altitudeFt == null) throw new Error('No altitude fix.');
      const timestamp = new Date().toISOString();
      const { checkin } = await saveSnapshot({
        date, context, kind: 'scheduled-auto', timestamp,
        altitudeFt: snap.altitudeFt, source: snap.source,
        gpsAltM: snap.gpsAltM, baroAltM: snap.baroAltM,
        pressureHpa: snap.pressureHpa, altAccuracyM: snap.altAccuracyM,
        note: 'Auto snapshot at scheduled time; check-in optional.',
      });
      await applyCheckinSleepAltitude(checkin);
      await deriveActualDayFromTrack(date).catch(() => null);
      captured.push({ context, date, timestamp, altitudeFt: snap.altitudeFt });
      // Snapshot is stored either way; prompt only if check-in not done.
      if (shouldPromptCheckin(checkin)) {
        await notifySnapshotCaptured(
          { context, date, timestamp, altitudeFt: snap.altitudeFt })
          .catch(() => false);
      }
    } catch {
      // No permission / no fix: ask once (per context/day) to capture via
      // the foreground check-in — unless the check-in is already answered.
      const row = await getCheckin(date, context).catch(() => null);
      if (shouldPromptCheckin(row)) {
        await notifySnapshotFailed({ context, date }).catch(() => false);
      }
    }
  }
  return captured;
}

TaskManager.defineTask(AUTO_SNAPSHOT_TASK, async () => {
  try {
    const captured = await runAutoSnapshots();
    return captured.length
      ? BackgroundFetch.BackgroundFetchResult.NewData
      : BackgroundFetch.BackgroundFetchResult.NoData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

/** Register the periodic task (idempotent; auto-snapshots are on by
 *  default). Also runs one immediate check, so opening the app after a
 *  scheduled time captures within the window; returns those captures so
 *  the UI can show a tappable toast. */
export async function registerAutoSnapshots(): Promise<CapturedSnapshot[]> {
  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (status === BackgroundFetch.BackgroundFetchStatus.Restricted
        || status === BackgroundFetch.BackgroundFetchStatus.Denied) return [];
    await BackgroundFetch.registerTaskAsync(AUTO_SNAPSHOT_TASK, {
      minimumInterval: 15 * 60, // seconds; OS may run it less often
      stopOnTerminate: false,
      startOnBoot: true,
    });
    return await runAutoSnapshots().catch(() => []);
  } catch { return []; }
}
export async function autoSnapshotsEnabled(): Promise<boolean> {
  return (await getSetting('autoSnapshots')) !== 'off'; // always-on default
}
export async function setAutoSnapshotsEnabled(on: boolean): Promise<void> {
  await setSetting('autoSnapshots', on ? 'on' : 'off');
  if (on) await registerAutoSnapshots();
}
