const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async (k: string) => mockStore.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mockStore.set(k, v);
    },
    removeItem: async (k: string) => {
      mockStore.delete(k);
    },
  }),
}));

import { clearSessionOpen, hasOpenSession, markIsOpen, markSessionOpen } from './soundSessionOpenMark';

// Platform plan 91, 1.8-110: the phone remembers a session left open, to say «Continue».

const NOW = Date.parse('2026-12-01T12:00:00.000Z');

beforeEach(() => mockStore.clear());

describe('soundSessionOpenMark', () => {
  it('trusts a mark only until the engine expiry', () => {
    expect(markIsOpen({ attemptId: 'a1', expiresAt: '2026-12-01T16:00:00.000Z' }, NOW)).toBe(true);
    expect(markIsOpen({ attemptId: 'a1', expiresAt: '2026-12-01T11:00:00.000Z' }, NOW)).toBe(false);
    expect(markIsOpen({ attemptId: 'a1', expiresAt: null }, NOW)).toBe(false);
    expect(markIsOpen({ expiresAt: '2026-12-01T16:00:00.000Z' }, NOW)).toBe(false);
    expect(markIsOpen('junk', NOW)).toBe(false);
  });

  it('marks, reads and clears', async () => {
    expect(await hasOpenSession(NOW)).toBe(false);
    await markSessionOpen('a1', '2026-12-01T16:00:00.000Z');
    expect(await hasOpenSession(NOW)).toBe(true);
    await clearSessionOpen();
    expect(await hasOpenSession(NOW)).toBe(false);
  });

  it('an unreadable mark is no mark', async () => {
    mockStore.set('open', '{not json');
    expect(await hasOpenSession(NOW)).toBe(false);
  });
});
