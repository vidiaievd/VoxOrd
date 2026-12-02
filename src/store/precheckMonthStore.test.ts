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
  isPrecheckSpent,
  loadPrecheckMonth,
  markPrecheckSpent,
  resetPrecheckMonth,
} from './precheckMonthStore';

/** Spent «Check»s are told once (platform plan 91, phase 1a, point 7; plan 96, step 5). */

const NOV = new Date('2026-11-29T12:00:00Z');
const DEC = new Date('2026-12-01T00:00:01Z');

beforeEach(() => {
  mockData.clear();
  resetPrecheckMonth();
});

it('marked without a period end — spent for the rest of that UTC month, not the next', () => {
  expect(isPrecheckSpent(NOV)).toBe(false);
  markPrecheckSpent(null, NOV);
  expect(isPrecheckSpent(NOV)).toBe(true);
  expect(isPrecheckSpent(DEC)).toBe(false);
});

it('marked until the period end — spent up to that instant, across a month boundary', () => {
  markPrecheckSpent('2026-12-15T08:00:00Z', NOV);
  expect(mockData.get('precheck.spentMonth')).toBe('{"until":"2026-12-15T08:00:00Z"}');
  expect(isPrecheckSpent(NOV)).toBe(true);
  expect(isPrecheckSpent(DEC)).toBe(true);
  expect(isPrecheckSpent(new Date('2026-12-15T07:59:59Z'))).toBe(true);
  expect(isPrecheckSpent(new Date('2026-12-15T08:00:00Z'))).toBe(false);
});

it('an unreadable period end falls back to the UTC month', () => {
  markPrecheckSpent('soon', NOV);
  expect(mockData.get('precheck.spentMonth')).toBe('2026-11');
  expect(isPrecheckSpent(NOV)).toBe(true);
  expect(isPrecheckSpent(DEC)).toBe(false);
});

it('kept across runs of the app — the old month form', async () => {
  mockData.set('precheck.spentMonth', '2026-11');
  await loadPrecheckMonth();
  expect(isPrecheckSpent(NOV)).toBe(true);
});

it('kept across runs of the app — the until form', async () => {
  mockData.set('precheck.spentMonth', '{"until":"2026-12-15T08:00:00Z"}');
  await loadPrecheckMonth();
  expect(isPrecheckSpent(DEC)).toBe(true);
});

it('a mark of an earlier month or a past end hides nothing; a broken mark hides nothing', async () => {
  mockData.set('precheck.spentMonth', '2000-01');
  await loadPrecheckMonth();
  expect(isPrecheckSpent(NOV)).toBe(false);

  resetPrecheckMonth();
  mockData.set('precheck.spentMonth', '{"until":"2026-11-01T00:00:00Z"}');
  await loadPrecheckMonth();
  expect(isPrecheckSpent(NOV)).toBe(false);

  resetPrecheckMonth();
  mockData.set('precheck.spentMonth', '{not json');
  await loadPrecheckMonth();
  expect(isPrecheckSpent(NOV)).toBe(false);
});
