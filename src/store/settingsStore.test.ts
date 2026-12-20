let mockStored: string | null = null;
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async () => mockStored,
    setItem: async (_key: string, value: string) => {
      mockStored = value;
    },
  }),
}));

import { settingsStore } from './settingsStore';

describe('settingsStore — «Media for rule review» (platform plan 91, 1.8-169)', () => {
  it('is on by default, also for settings saved before it existed', async () => {
    expect(settingsStore.getAll().offlineReviewMedia).toBe(true);
    mockStored = JSON.stringify({ offlineMediaOnCellular: true });
    await settingsStore.load();
    expect(settingsStore.getAll()).toMatchObject({ offlineMediaOnCellular: true, offlineReviewMedia: true });
  });

  it('keeps the learner switching it off', async () => {
    await settingsStore.set('offlineReviewMedia', false);
    await settingsStore.load();
    expect(settingsStore.getAll().offlineReviewMedia).toBe(false);
  });
});
