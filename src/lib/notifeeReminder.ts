import { Platform } from 'react-native';
import notifee, {
  AlarmType,
  AndroidImportance,
  AndroidNotificationSetting,
  RepeatFrequency,
  TriggerType,
} from '@notifee/react-native';
import type { ReminderScheduler } from './reminder';
import { LOGO_COLORS } from '../components/ui/logoShapes';

/*
 * The daily study reminder on top of notifee (plan 97, step 16b, OQ-132 (a)). One trigger
 * notification with a fixed id, repeated every day, so rescheduling replaces it rather than
 * adding a second one. notifee restores its triggers after a reboot by itself.
 *
 * Exact when the learner allows «Alarms & reminders» (SCHEDULE_EXACT_ALARM, off by default for a
 * new install on Android 14+), else inexact — and Android may move an inexact alarm set a day
 * ahead by up to an hour (19:00 rang at 19:25, platform plan 91, 1.8-73 / OQ-136 (b)). Both fire
 * in Doze.
 */

/** Whether an exact alarm may be set now; false off Android or when the settings cannot be read. */
export async function exactAlarmAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const settings = await notifee.getNotificationSettings();
    return settings.android.alarm === AndroidNotificationSetting.ENABLED;
  } catch {
    return false;
  }
}

export const REMINDER_NOTIFICATION_ID = 'voxord-daily-reminder';
export const REMINDER_CHANNEL_ID = 'study-reminder';

/** The next moment at hour:minute local time strictly after `now` (today or tomorrow). */
export function nextDailyTimestamp(now: Date, hour: number, minute: number): number {
  const at = new Date(now.getTime());
  at.setHours(hour, minute, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at.getTime();
}

export function createNotifeeReminderScheduler(now: () => Date = () => new Date()): ReminderScheduler {
  return {
    async scheduleDaily(hour, minute, text) {
      const channelId = await notifee.createChannel({
        id: REMINDER_CHANNEL_ID,
        name: text.channelName ?? text.title,
        importance: AndroidImportance.DEFAULT,
      });
      const exact = await exactAlarmAllowed();
      await notifee.createTriggerNotification(
        {
          id: REMINDER_NOTIFICATION_ID,
          title: text.title,
          body: text.body,
          android: {
            channelId,
            pressAction: { id: 'default' },
            // Without its own shape the status bar would draw the launcher icon as a blank disc.
            smallIcon: 'ic_notification',
            color: LOGO_COLORS.bubble,
          },
        },
        {
          type: TriggerType.TIMESTAMP,
          timestamp: nextDailyTimestamp(now(), hour, minute),
          repeatFrequency: RepeatFrequency.DAILY,
          alarmManager: {
            type: exact ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE,
          },
        },
      );
      return { exact };
    },
    exactAllowed: exactAlarmAllowed,
    async openExactSettings() {
      await notifee.openAlarmPermissionSettings();
    },
    async cancel() {
      await notifee.cancelTriggerNotification(REMINDER_NOTIFICATION_ID);
    },
  };
}
