import notifee, {
  AlarmType,
  AndroidImportance,
  RepeatFrequency,
  TriggerType,
} from '@notifee/react-native';
import type { ReminderScheduler } from './reminder';

/*
 * The daily study reminder on top of notifee (plan 97, step 16b, OQ-132 (a)). One trigger
 * notification with a fixed id, repeated every day, so rescheduling replaces it rather than
 * adding a second one. The alarm is inexact but fires in Doze: an exact alarm needs the
 * SCHEDULE_EXACT_ALARM right (denied by default on Android 14), and a reminder a few minutes
 * late is fine. notifee restores its triggers after a reboot by itself.
 */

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
      await notifee.createTriggerNotification(
        {
          id: REMINDER_NOTIFICATION_ID,
          title: text.title,
          body: text.body,
          android: { channelId, pressAction: { id: 'default' } },
        },
        {
          type: TriggerType.TIMESTAMP,
          timestamp: nextDailyTimestamp(now(), hour, minute),
          repeatFrequency: RepeatFrequency.DAILY,
          alarmManager: { type: AlarmType.SET_AND_ALLOW_WHILE_IDLE },
        },
      );
    },
    async cancel() {
      await notifee.cancelTriggerNotification(REMINDER_NOTIFICATION_ID);
    },
  };
}
