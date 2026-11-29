jest.mock('react-native-blob-util', () => ({ fs: { dirs: { DocumentDir: '/docs' } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => undefined }),
}));

import type { TrainerReference } from '../api/pronunciationTrainer';
import { fileOf, MAX_REFERENCES, NONE_TTL_MS, TrainerCache, type TrainerCacheDeps } from './trainerCache';

function makeCache(overrides: Partial<TrainerCacheDeps> = {}) {
  const disk = new Set<string>();
  let index: string | null = null;
  let now = 1000;
  const deps: TrainerCacheDeps = {
    files: {
      dir: () => '/docs/trainer',
      ensureDir: async () => undefined,
      exists: async path => disk.has(path),
      download: async (_url, path) => {
        disk.add(path);
        return 40000;
      },
      remove: async path => {
        disk.delete(path);
      },
    },
    readIndex: async () => index,
    writeIndex: async raw => {
      index = raw;
    },
    now: () => now,
    ...overrides,
  };
  return { cache: new TrainerCache(deps), disk, tick: (ms: number) => (now += ms), index: () => index };
}

const ok = (word = 'takk'): TrainerReference => ({
  status: 'ok',
  word,
  clipUrl: `https://minio/${word}.wav?sig`,
  durationMs: 520,
  peaks: [0.5, 1],
  sounds: [{ symbol: 't', startMs: 100, durationMs: 60 }],
  tone: null,
});

describe('TrainerCache', () => {
  it('asks the server once and plays the kept file afterwards', async () => {
    const { cache, disk } = makeCache();
    const fetch = jest.fn(async () => ok());

    const first = await cache.reference('nb', 'Takk', fetch);
    const second = await cache.reference('nb', 'takk', fetch);

    expect(fetch).toHaveBeenCalledTimes(1);
    const file = `/docs/trainer/${fileOf('nb:takk')}`;
    expect(disk.has(file)).toBe(true);
    expect(first).toEqual(second);
    expect(second).toMatchObject({ status: 'ok', url: `file://${file}`, durationMs: 520, peaks: [0.5, 1] });
    expect(await cache.lookup('nb', 'takk')).toEqual(second);
  });

  it('asks once for two screens wanting the same word at the same time', async () => {
    const { cache } = makeCache();
    const fetch = jest.fn(async () => ok());
    await Promise.all([cache.reference('nb', 'takk', fetch), cache.reference('nb', 'takk', fetch)]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('plays from the link when the file could not be written, and asks again next time', async () => {
    const { cache } = makeCache({
      files: {
        dir: () => '/d',
        ensureDir: async () => undefined,
        exists: async () => false,
        download: async () => {
          throw new Error('disk full');
        },
        remove: async () => undefined,
      },
    });
    const fetch = jest.fn(async () => ok());
    expect(await cache.reference('nb', 'takk', fetch)).toMatchObject({ url: 'https://minio/takk.wav?sig' });
    await cache.reference('nb', 'takk', fetch);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('believes «no reference» for a week', async () => {
    const { cache, tick } = makeCache();
    await cache.reference('nb', 'heter', async () => ({ status: 'none', word: 'heter', reason: 'tone_mismatch', tone: 2 }));
    expect(await cache.lookup('nb', 'heter')).toEqual({ status: 'none', word: 'heter', reason: 'tone_mismatch', tone: 2 });
    tick(NONE_TTL_MS + 1);
    expect(await cache.lookup('nb', 'heter')).toBeNull();
  });

  it('forgets a file the system removed', async () => {
    const { cache, disk } = makeCache();
    await cache.reference('nb', 'takk', async () => ok());
    disk.clear();
    expect(await cache.lookup('nb', 'takk')).toBeNull();
  });

  it('drops the oldest references past the cap, files included', async () => {
    const { cache, disk, tick } = makeCache();
    for (let i = 0; i <= MAX_REFERENCES; i++) {
      tick(1);
      await cache.reference('nb', `w${i}`, async () => ok(`w${i}`));
    }
    expect(await cache.lookup('nb', 'w0')).toBeNull();
    expect(disk.has(`/docs/trainer/${fileOf('nb:w0')}`)).toBe(false);
    expect(await cache.lookup('nb', `w${MAX_REFERENCES}`)).not.toBeNull();
  });

  it('keeps the words of a reading for the trainer to open offline', async () => {
    const { cache } = makeCache();
    expect(await cache.words('ex-1')).toBeNull();
    await cache.keepWords('ex-1', { language: 'nb', words: [{ itemId: 'p1', word: 'takk', weak: true }] });
    expect(await cache.words('ex-1')).toEqual({ language: 'nb', words: [{ itemId: 'p1', word: 'takk', weak: true }] });
  });

  it('names files with letters, digits and underscores only', () => {
    expect(fileOf('nb:blåbær')).toMatch(/^[A-Za-z0-9_]+\.wav$/);
    expect(fileOf('nb:blåbær')).not.toBe(fileOf('nb:blabaer'));
  });
});
