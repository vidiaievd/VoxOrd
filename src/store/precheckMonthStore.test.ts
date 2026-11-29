const mockData = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async (k: string) => mockData.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mockData.set(k, v);
    },
  }),
}));

import {
  isPrecheckMonthSpent,
  loadPrecheckMonth,
  markPrecheckMonthSpent,
  resetPrecheckMonth,
} from './precheckMonthStore';

/** A month of «Check» spent is told once (platform plan 91, phase 1a, point 7). */

const NOV = new Date('2026-11-29T12:00:00Z');
const DEC = new Date('2026-12-01T00:00:01Z');

beforeEach(() => {
  mockData.clear();
  resetPrecheckMonth();
});

it('marked — spent for the rest of that UTC month, not the next', () => {
  expect(isPrecheckMonthSpent(NOV)).toBe(false);
  markPrecheckMonthSpent(NOV);
  expect(isPrecheckMonthSpent(NOV)).toBe(true);
  expect(isPrecheckMonthSpent(DEC)).toBe(false);
});

it('kept across runs of the app', async () => {
  mockData.set('precheck.spentMonth', '2026-11');
  await loadPrecheckMonth();
  expect(isPrecheckMonthSpent(NOV)).toBe(true);
});

it('a mark of an earlier month hides nothing', async () => {
  mockData.set('precheck.spentMonth', '2000-01');
  await loadPrecheckMonth();
  expect(isPrecheckMonthSpent(NOV)).toBe(false);
});
