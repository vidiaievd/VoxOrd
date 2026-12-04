jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => undefined }),
}));

import notifee, { AlarmType, RepeatFrequency, TriggerType } from '@notifee/react-native';
import {
  createNotifeeReminderScheduler,
  nextDailyTimestamp,
  REMINDER_CHANNEL_ID,
  REMINDER_NOTIFICATION_ID,
} from './notifeeReminder';
import { saveReminder, setReminderScheduler } from './reminder';

const mocked = notifee as jest.Mocked<typeof notifee>;

describe('nextDailyTimestamp', () => {
  it('takes today when the time is still ahead', () => {
    const now = new Date(2026, 11, 4, 10, 30);
    expect(nextDailyTimestamp(now, 19, 0)).toBe(new Date(2026, 11, 4, 19, 0).getTime());
  });

  it('takes tomorrow when the time has passed or is now', () => {
    const now = new Date(2026, 11, 4, 19, 0);
    expect(nextDailyTimestamp(now, 19, 0)).toBe(new Date(2026, 11, 5, 19, 0).getTime());
    expect(nextDailyTimestamp(new Date(2026, 11, 4, 21, 5), 8, 0)).toBe(new Date(2026, 11, 5, 8, 0).getTime());
  });

  it('rolls over the end of a month', () => {
    expect(nextDailyTimestamp(new Date(2026, 11, 31, 22, 0), 12, 0)).toBe(new Date(2027, 0, 1, 12, 0).getTime());
  });
});

describe('createNotifeeReminderScheduler', () => {
  const now = () => new Date(2026, 11, 4, 10, 0);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('schedules one daily notification with a fixed id on the reminder channel', async () => {
    await createNotifeeReminderScheduler(now).scheduleDaily(17, 0, {
      title: 'Пора позаниматься',
      body: '15 минут сегодня',
      channelName: 'Напоминания о занятиях',
    });

    expect(mocked.createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: REMINDER_CHANNEL_ID, name: 'Напоминания о занятиях' }),
    );
    expect(mocked.createTriggerNotification).toHaveBeenCalledWith(
      {
        id: REMINDER_NOTIFICATION_ID,
        title: 'Пора позаниматься',
        body: '15 минут сегодня',
        android: { channelId: REMINDER_CHANNEL_ID, pressAction: { id: 'default' } },
      },
      {
        type: TriggerType.TIMESTAMP,
        timestamp: new Date(2026, 11, 4, 17, 0).getTime(),
        repeatFrequency: RepeatFrequency.DAILY,
        alarmManager: { type: AlarmType.SET_AND_ALLOW_WHILE_IDLE },
      },
    );
  });

  it('names the channel by the title when no channel name is given', async () => {
    await createNotifeeReminderScheduler(now).scheduleDaily(8, 0, { title: 'Time to practise', body: 'b' });
    expect(mocked.createChannel).toHaveBeenCalledWith(expect.objectContaining({ name: 'Time to practise' }));
  });

  it('cancels the same notification', async () => {
    await createNotifeeReminderScheduler(now).cancel();
    expect(mocked.cancelTriggerNotification).toHaveBeenCalledWith(REMINDER_NOTIFICATION_ID);
  });
});

describe('saveReminder through notifee', () => {
  const text = { title: 't', body: 'b' };

  beforeEach(() => {
    jest.clearAllMocks();
    setReminderScheduler(createNotifeeReminderScheduler(() => new Date(2026, 11, 4, 10, 0)));
  });

  afterAll(() => setReminderScheduler(null));

  it('rings when switched on', async () => {
    await expect(saveReminder({ enabled: true, hour: 21, minute: 0 }, text)).resolves.toBe(true);
    expect(mocked.createTriggerNotification).toHaveBeenCalledTimes(1);
  });

  it('cancels when switched off', async () => {
    await expect(saveReminder({ enabled: false, hour: 21, minute: 0 }, text)).resolves.toBe(false);
    expect(mocked.cancelTriggerNotification).toHaveBeenCalledWith(REMINDER_NOTIFICATION_ID);
    expect(mocked.createTriggerNotification).not.toHaveBeenCalled();
  });

  it('answers false when notifee refuses', async () => {
    mocked.createTriggerNotification.mockRejectedValueOnce(new Error('no channel'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(saveReminder({ enabled: true, hour: 21, minute: 0 }, text)).resolves.toBe(false);
    warn.mockRestore();
  });
});
