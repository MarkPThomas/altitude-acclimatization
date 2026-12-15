// Daily check-in prompt notifications (07:30 / 13:00 / 21:00 local default).
// Local notifications only — no server, works offline in a tent.
import * as Notifications from 'expo-notifications';
import { CONTEXTS, normalizePromptTimes, type CheckinContext } from './core/checkins.ts';
import { getSetting, setSetting } from './db.ts';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

export async function promptTimes(): Promise<Record<CheckinContext, string>> {
  try { return normalizePromptTimes(JSON.parse((await getSetting('promptTimes')) || '{}')); }
  catch { return normalizePromptTimes({}); }
}
/** (Re)schedule the three daily prompts. Returns false if permission denied. */
export async function scheduleCheckinPrompts(): Promise<boolean> {
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return false;
  await Notifications.setNotificationChannelAsync('checkins', {
    name: 'Check-in prompts', importance: Notifications.AndroidImportance.DEFAULT,
  }).catch(() => null); // Android-only; harmless elsewhere
  await Notifications.cancelAllScheduledNotificationsAsync();
  const times = await promptTimes();
  for (const context of CONTEXTS) {
    const [hour, minute] = times[context].split(':').map(Number);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${context[0].toUpperCase()}${context.slice(1)} check-in`,
        body: 'How are you feeling? 1–5 symptom check-in + SpO2 if you have it.',
        data: { context },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour, minute, channelId: 'checkins',
      },
    });
  }
  await setSetting('promptsScheduled', '1');
  return true;
}
export async function cancelCheckinPrompts(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await setSetting('promptsScheduled', '');
}
export async function promptsScheduled(): Promise<boolean> {
  return (await getSetting('promptsScheduled')) === '1';
}
