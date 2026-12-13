import { PermissionsAndroid, Platform } from 'react-native';
import { createAsyncStorage } from '@react-native-async-storage/async-storage';

/*
 * The daily study reminder (plan 97, Р10): a time the learner picks on the onboarding's rhythm
 * screen, kept on the phone only — no server logic. The notification itself is scheduled by
 * notifee (`notifeeReminder.ts`, wired in App.tsx — step 16b); without a scheduler the choice and
 * the permission are kept and nothing rings.
 */

export interface ReminderSetting {
  enabled: boolean;
  /** Local time, 24 h. */
  hour: number;
  minute: number;
}

export const DEFAULT_REMINDER: ReminderSetting = { enabled: false, hour: 19, minute: 0 };

/** Times the rhythm screen offers (no time picker library on the phone). */
export const REMINDER_TIMES: ReadonlyArray<{ hour: number; minute: number }> = [
  { hour: 8, minute: 0 },
  { hour: 12, minute: 0 },
  { hour: 17, minute: 0 },
  { hour: 19, minute: 0 },
  { hour: 21, minute: 0 },
];

export function formatReminderTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Words of the notification; `channelName` names it in the phone's notification settings. */
export interface ReminderText {
  title: string;
  body: string;
  channelName?: string;
}

/** Schedules or cancels the one daily notification. */
export interface ReminderScheduler {
  /** Answers whether the alarm set is exact (minute-true) or inexact (up to an hour late). */
  scheduleDaily(hour: number, minute: number, text: ReminderText): Promise<{ exact: boolean }>;
  cancel(): Promise<void>;
  /** Whether an exact alarm may be set now (Android «Alarms & reminders»). */
  exactAllowed(): Promise<boolean>;
  /** The system screen where the learner allows exact alarms for the app. */
  openExactSettings(): Promise<void>;
}

let scheduler: ReminderScheduler | null = null;

/** Wired at start-up (App.tsx, plan 97 step 16b); tests swap it. */
export function setReminderScheduler(next: ReminderScheduler | null): void {
  scheduler = next;
}

/** Whether a chosen time will really ring on this build. */
export function hasReminderScheduler(): boolean {
  return scheduler !== null;
}

const storage = createAsyncStorage('voxord_reminder');

export async function loadReminder(): Promise<ReminderSetting> {
  try {
    const raw = await storage.getItem('setting');
    return raw ? { ...DEFAULT_REMINDER, ...(JSON.parse(raw) as Partial<ReminderSetting>) } : DEFAULT_REMINDER;
  } catch {
    return DEFAULT_REMINDER;
  }
}

/**
 * Keeps the choice and (re)schedules the notification. Answers whether a notification was
 * really scheduled — false without a scheduler, or with the reminder off.
 */
export async function saveReminder(
  setting: ReminderSetting,
  text: ReminderText,
): Promise<boolean> {
  try {
    await storage.setItem('setting', JSON.stringify(setting));
    // Kept so the reminder can be set again without the screen that wrote it (`refreshReminder`).
    await storage.setItem('text', JSON.stringify(text));
  } catch (e) {
    console.warn('[Reminder] Failed to save:', e);
  }
  if (!scheduler) return false;
  try {
    if (!setting.enabled) {
      await scheduler.cancel();
      return false;
    }
    const { exact } = await scheduler.scheduleDaily(setting.hour, setting.minute, text);
    await storage.setItem('exact', exact ? '1' : '0');
    return true;
  } catch (e) {
    console.warn('[Reminder] Failed to schedule:', e);
    return false;
  }
}

/**
 * Sets the reminder again when the right to an exact alarm changed since it was set — the
 * learner came back from «Alarms & reminders», or took the right away (platform plan 91,
 * OQ-136 (b)). Called when the app comes to the front; does nothing when nothing changed, the
 * reminder is off, or there is no scheduler. Never throws.
 */
export async function refreshReminder(): Promise<void> {
  if (!scheduler) return;
  try {
    const setting = await loadReminder();
    if (!setting.enabled) return;
    const rawText = await storage.getItem('text');
    if (!rawText) return;
    const allowed = await scheduler.exactAllowed();
    if ((await storage.getItem('exact')) === (allowed ? '1' : '0')) return;
    const { exact } = await scheduler.scheduleDaily(setting.hour, setting.minute, JSON.parse(rawText) as ReminderText);
    await storage.setItem('exact', exact ? '1' : '0');
  } catch (e) {
    console.warn('[Reminder] Failed to refresh:', e);
  }
}

/** Whether a reminder set now would be exact; null when nothing will ring on this build. */
export async function reminderIsExact(): Promise<boolean | null> {
  if (!scheduler) return null;
  try {
    return await scheduler.exactAllowed();
  } catch {
    return false;
  }
}

/** Opens the system screen of exact alarms; false when it could not be opened. */
export async function openExactReminderSettings(): Promise<boolean> {
  if (!scheduler) return false;
  try {
    await scheduler.openExactSettings();
    return true;
  } catch {
    return false;
  }
}

/**
 * Asks for the right to show notifications where the system wants it asked (Android 13+);
 * older Android grants it with the install. Answers whether notifications may be shown.
 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (typeof Platform.Version === 'number' && Platform.Version < 33) return true;
  try {
    const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return answer === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}
