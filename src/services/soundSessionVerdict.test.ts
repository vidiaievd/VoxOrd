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

import type { TakeResult } from '../api/soundSession';
import { dropVerdict, keepVerdict, keptVerdict, verdictFor } from './soundSessionVerdict';

// Platform plan 91, 1.8-103: the last take's verdict waits on the phone until «Next».

const take = { outcome: 'judged', events: [], session: { attemptId: 'a1', takeIndex: 3 } } as unknown as TakeResult;

beforeEach(() => mockStore.clear());

describe('soundSessionVerdict', () => {
  it('is the verdict only of the same session that has not moved since', () => {
    expect(verdictFor(take, { attemptId: 'a1', takeIndex: 3 })).toBe(take);
    expect(verdictFor(take, { attemptId: 'a1', takeIndex: 4 })).toBeNull();
    expect(verdictFor(take, { attemptId: 'a2', takeIndex: 3 })).toBeNull();
    expect(verdictFor({ session: null }, { attemptId: 'a1', takeIndex: 3 })).toBeNull();
    expect(verdictFor('junk', { attemptId: 'a1', takeIndex: 3 })).toBeNull();
  });

  it('keeps, gives back, and drops a stale one on the way', async () => {
    await keepVerdict(take);
    expect(await keptVerdict({ attemptId: 'a1', takeIndex: 3 })).toEqual(take);
    expect(await keptVerdict({ attemptId: 'a1', takeIndex: 5 })).toBeNull();
    expect(mockStore.size).toBe(0);
    await keepVerdict(take);
    await dropVerdict();
    expect(await keptVerdict({ attemptId: 'a1', takeIndex: 3 })).toBeNull();
  });
});
