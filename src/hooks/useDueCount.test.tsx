import React from 'react';
import renderer, { act } from 'react-test-renderer';

let mockSwr: {
  status: 'loading' | 'loaded' | 'error';
  data: { dueNowCount: number; dueNowWordCount?: number } | null;
  error: Error | null;
  stale: boolean;
};
const mockRefresh = jest.fn(async () => {});
const mockSwrKeys: (string | null)[] = [];
jest.mock('./useSwrResource', () => ({
  useSwrResource: (key: string | null) => {
    mockSwrKeys.push(key);
    return { ...mockSwr, refreshing: false, refresh: mockRefresh };
  },
}));

let mockAuth = 'signedIn';
jest.mock('./useAuth', () => ({ useAuth: () => ({ status: mockAuth }) }));

const mockReplicaCount = jest.fn<
  Promise<{ total: number; words: number; exercises: number } | null>,
  []
>();
const mockRefreshCopy = jest.fn(async (_maxAgeMs: number) => {});
jest.mock('../services/vocabularyReplica', () => ({
  shouldUseReplica: (e: Error) => e.message === 'out of reach',
  vocabularyReplica: {
    dueSplit: () => mockReplicaCount(),
    refreshIfOlderThan: (maxAgeMs: number) => mockRefreshCopy(maxAgeMs),
  },
}));

jest.mock('../api/srs', () => ({ getSrsStats: jest.fn() }));

import {
  DUE_COUNT_MAX_AGE_MS,
  useDueCount,
  type DueCount,
} from './useDueCount';

let seen: DueCount;
function Probe({ focus }: { focus?: string }) {
  seen = useDueCount(focus);
  return null;
}

async function render(focus?: string) {
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<Probe focus={focus} />);
  });
  return tree;
}

beforeEach(() => {
  mockSwr = {
    status: 'loaded',
    data: { dueNowCount: 18 },
    error: null,
    stale: false,
  };
  mockAuth = 'signedIn';
  mockSwrKeys.length = 0;
  mockRefresh.mockClear();
  mockReplicaCount.mockReset();
  mockRefreshCopy.mockClear();
});

describe('useDueCount', () => {
  it('online: the server count, under the key Today reads', async () => {
    await render();
    expect(seen).toMatchObject({ count: 18, fromReplica: false, status: 'loaded' });
    expect(mockSwrKeys).toContain('srs-stats');
    expect(mockReplicaCount).not.toHaveBeenCalled();
  });

  it('online: the server splits its count into words and the rest (1.8-179)', async () => {
    mockSwr.data = { dueNowCount: 170, dueNowWordCount: 120 };
    await render();
    expect(seen.split).toEqual({ words: 120, exercises: 50 });
  });

  it('online from an older server: no split', async () => {
    await render();
    expect(seen.split).toBeNull();
  });

  // Platform plan 91, 1.8-77: the copy followed the server only when the session came online.
  it('online: a fresh server count brings the copy up to date, an old or offline one does not', async () => {
    await render();
    expect(mockRefreshCopy).toHaveBeenCalledWith(DUE_COUNT_MAX_AGE_MS);

    mockRefreshCopy.mockClear();
    mockSwr = { ...mockSwr, stale: true };
    await render();
    mockSwr = { ...mockSwr, stale: false, error: new Error('out of reach') };
    mockReplicaCount.mockResolvedValue(null);
    await render();
    expect(mockRefreshCopy).not.toHaveBeenCalled();
  });

  it('offline with a copy: the copy count, even over a stale cached one', async () => {
    mockSwr = {
      status: 'loaded',
      data: { dueNowCount: 18 },
      error: new Error('out of reach'),
      stale: true,
    };
    // Words and exercise cards both: the copy counts what dueNowCount counts (1.8-75).
    mockReplicaCount.mockResolvedValue({ total: 11, words: 4, exercises: 7 });
    await render();
    expect(seen).toMatchObject({
      count: 11,
      fromReplica: true,
      status: 'loaded',
      split: { words: 4, exercises: 7 },
    });
  });

  it('offline without a copy: unknown, so no badge', async () => {
    mockSwr = {
      status: 'error',
      data: null,
      error: new Error('out of reach'),
      stale: false,
    };
    mockReplicaCount.mockResolvedValue(null);
    await render();
    expect(seen).toMatchObject({
      count: null,
      fromReplica: false,
      status: 'unavailable',
    });
  });

  it('a refusal from the server is not offline: no copy, no count', async () => {
    mockSwr = {
      status: 'error',
      data: null,
      error: new Error('403'),
      stale: false,
    };
    await render();
    expect(seen).toMatchObject({
      count: null,
      fromReplica: false,
      status: 'unavailable',
    });
    expect(mockReplicaCount).not.toHaveBeenCalled();
  });

  it('signed out: asks nobody', async () => {
    mockAuth = 'signedOut';
    mockSwr = { status: 'loading', data: null, error: null, stale: false };
    await render();
    expect(mockSwrKeys.every(k => k === null)).toBe(true);
    expect(seen.count).toBeNull();
  });

  it('fetches again on arrival only when the count is over a minute old', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const tree = await render('Today');
    expect(mockRefresh).not.toHaveBeenCalled();

    now.mockReturnValue(1_000_000 + 10_000);
    await act(async () => tree.update(<Probe focus="Practice" />));
    expect(mockRefresh).not.toHaveBeenCalled();

    now.mockReturnValue(1_000_000 + DUE_COUNT_MAX_AGE_MS + 1);
    await act(async () => tree.update(<Probe focus="Courses" />));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });
});
