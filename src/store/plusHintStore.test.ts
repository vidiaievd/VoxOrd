jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => undefined }),
}));

import { CLOSED_KEY, closePlusHint, resetPlusHintSession, takePlusHint, type AsyncKeyValue } from './plusHintStore';

/** The quiet line about Plus is rare by rule (platform plan 91, phase 1a, point 7). */

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-11-29T12:00:00Z');
const SETTINGS = { perSession: 1, quietDays: 14 };

function memory(): AsyncKeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async k => data.get(k) ?? null,
    setItem: async (k, v) => {
      data.set(k, v);
    },
  };
}

beforeEach(() => resetPlusHintSession());

it('one card per run of the app; that card keeps it', async () => {
  const store = memory();
  expect(await takePlusHint('a1', NOW, SETTINGS, store)).toBe(true);
  expect(await takePlusHint('a2', NOW, SETTINGS, store)).toBe(false);
  expect(await takePlusHint('a1', NOW, SETTINGS, store)).toBe(true);
});

it('two cards asking at once do not both take the place', async () => {
  const store = memory();
  const [a, b] = await Promise.all([
    takePlusHint('a1', NOW, SETTINGS, store),
    takePlusHint('a2', NOW, SETTINGS, store),
  ]);
  expect([a, b].filter(Boolean)).toHaveLength(1);
});

it('closed — away for the quiet days, back after them', async () => {
  const store = memory();
  await closePlusHint(NOW, store);
  expect(store.data.get(CLOSED_KEY)).toBe(String(NOW));
  expect(await takePlusHint('a1', NOW + 13 * DAY, SETTINGS, store)).toBe(false);
  expect(await takePlusHint('a1', NOW + 15 * DAY, SETTINGS, store)).toBe(true);
});

it('a storage that cannot be read shows nothing', async () => {
  const broken: AsyncKeyValue = {
    getItem: async () => {
      throw new Error('no');
    },
    setItem: async () => undefined,
  };
  expect(await takePlusHint('a1', NOW, SETTINGS, broken)).toBe(false);
});
