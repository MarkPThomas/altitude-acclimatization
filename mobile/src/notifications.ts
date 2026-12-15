// Snapshot notifications: the altitude snapshot is taken automatically at
// each scheduled time first; only then does a notification prompt for the
// OPTIONAL feeling check-in. Tapping it opens Today at that context (App
// listens for the response). Ignoring it loses nothing. No notification
// when a manual check-in/snapshot already covered the context.
// Local notifications only — no server, works offline in a tent.
import * as Notifications from 'expo-notifications';
import {
  normalizePromptTimes, type CheckinContext,
} from './core/checkins.ts';
import { formatAltitudeFt, normalizeUnitSystem } from './core/units.ts';
import { getSetting, setSetting } from './db.ts';

// Foreground: App shows its own tappable toast, so no system banner too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: false, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

export async function promptTimes(): Promise<Record<CheckinContext, string>> {
  try { return normalizePromptTimes(JSON.parse((await getSetting('promptTimes')) || '{}')); }
  catch { return normalizePromptTimes({}); }
}
async function ensureChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync('checkins', {
    name: 'Altitude snapshot check-ins',
    importance: Notifications.AndroidImportance.DEFAULT,
  }).catch(() => null); // Android-only; harmless elsewhere
}
/** Enable snapshot notifications (default on): request permission, clear
 *  any daily-trigger prompts scheduled by older builds (those fired
 *  before/regardless of the snapshot and could duplicate). */
export async function enableSnapshotNotifications(): Promise<boolean> {
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return false;
  await ensureChannel();
  await Notifications.cancelAllScheduledNotificationsAsync();
  await setSetting('snapshotNotifications', 'on');
  await setSetting('promptsScheduled', '1'); // legacy flag, kept in sync
  return true;
}
/** First-launch: ask once if never decided and not muted in Settings. */
export async function ensureSnapshotNotifications(): Promise<void> {
  if ((await getSetting('snapshotNotifications')) === 'off') return;
  const perm = await Notifications.getPermissionsAsync();
  if (perm.granted) { await ensureChannel(); return; }
  if (perm.canAskAgain) await enableSnapshotNotifications().catch(() => false);
}
export async function muteSnapshotNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await setSetting('snapshotNotifications', 'off');
  await setSetting('promptsScheduled', '');
}
export async function snapshotNotificationsEnabled(): Promise<boolean> {
  if ((await getSetting('snapshotNotifications')) === 'off') return false;
  const perm = await Notifications.getPermissionsAsync();
  return perm.granted;
}
// Back-compat names for Settings.
export const scheduleCheckinPrompts = enableSnapshotNotifications;
export const cancelCheckinPrompts = muteSnapshotNotifications;
export const promptsScheduled = snapshotNotificationsEnabled;

const cap = (c: string) => `${c[0].toUpperCase()}${c.slice(1)}`;
/** Fire the optional-check-in prompt after a snapshot was stored. */
export async function notifySnapshotCaptured(opts: {
  context: CheckinContext; date: string; timestamp: string;
  altitudeFt: number | null;
}): Promise<boolean> {
  if ((await getSetting('snapshotNotifications')) === 'off') return false;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return false;
  await ensureChannel();
  const units = normalizeUnitSystem(await getSetting('unitSystem'));
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${cap(opts.context)} altitude snapshot saved`,
      body: `${formatAltitudeFt(opts.altitudeFt, units)} recorded. ` +
        'Check-in is optional — tap to add how you feel.',
      data: { type: 'snapshot-checkin', context: opts.context,
        date: opts.date, snapshotTimestamp: opts.timestamp },
    },
    trigger: null, // immediate: snapshot already stored
  });
  return true;
}
/** Snapshot could not be captured (e.g. background location not granted):
 *  prompt once to open the check-in, which captures in the foreground. */
export async function notifySnapshotFailed(opts: {
  context: CheckinContext; date: string;
}): Promise<boolean> {
  const marker = `snapshotNotifyFailed:${opts.date}:${opts.context}`;
  if (await getSetting(marker)) return false;
  if ((await getSetting('snapshotNotifications')) === 'off') return false;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return false;
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${cap(opts.context)} altitude snapshot needs you`,
      body: 'Background capture failed (location permission?). ' +
        'Tap to open the check-in and capture it in the foreground.',
      data: { type: 'snapshot-checkin', context: opts.context, date: opts.date },
    },
    trigger: null,
  });
  await setSetting(marker, '1');
  return true;
}
