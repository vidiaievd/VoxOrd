const mockStorages = new Map<string, Map<string, string>>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: (name: string) => {
    if (!mockStorages.has(name)) mockStorages.set(name, new Map());
    const items = mockStorages.get(name)!;
    return {
      getItem: async (key: string) => items.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        items.set(key, value);
      },
    };
  },
}));

import {
  getMemoryCache,
  readCacheSnapshot,
  setCacheStorage,
  setMemoryCache,
  writeCacheSnapshot,
} from './swrCache';

describe('swrCache, one account at a time (platform plan 91, 1.8-167)', () => {
  beforeEach(() => {
    mockStorages.clear();
    setCacheStorage(null);
  });

  it('keeps snapshots in the storage of the account open now', async () => {
    setCacheStorage('cache-pia');
    await writeCacheSnapshot('course-home:c1', { progress: 3 });

    expect(mockStorages.get('cache-pia')?.get('course-home:c1')).toBe('{"progress":3}');
    expect(await readCacheSnapshot('course-home:c1')).toEqual({ progress: 3 });
  });

  it('shows another account nothing of the one before, in memory or on disk', async () => {
    setCacheStorage('cache-bartek');
    setMemoryCache('course-home:c1', { progress: 9 });
    await writeCacheSnapshot('course-home:c1', { progress: 9 });

    setCacheStorage('cache-pia');

    expect(getMemoryCache('course-home:c1')).toBeUndefined();
    expect(await readCacheSnapshot('course-home:c1')).toBeNull();
  });

  it('reads and writes nothing while no account is open', async () => {
    await writeCacheSnapshot('course-home:c1', { progress: 1 });

    expect(mockStorages.size).toBe(0);
    expect(await readCacheSnapshot('course-home:c1')).toBeNull();
  });
});
