jest.mock('react-native-blob-util', () => ({ fs: { dirs: { DocumentDir: '/docs' } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => undefined }),
}));

import { WordAudio, type WordAudioDeps } from './wordAudio';

function make(over: Partial<WordAudioDeps> = {}) {
  const disk = new Set<string>();
  let index: string | null = null;
  const deps: WordAudioDeps = {
    files: {
      dir: () => '/words',
      ensureDir: async () => undefined,
      exists: async path => disk.has(path),
      download: async (_url, path) => {
        disk.add(path);
        return 1;
      },
      remove: async path => {
        disk.delete(path);
      },
    },
    fetchAsset: jest.fn(async id => ({ id, mimeType: 'audio/mpeg', url: `https://media/${id}` })),
    readIndex: async () => index,
    writeIndex: async raw => {
      index = raw;
    },
    ...over,
  };
  return { deps, disk, audio: new WordAudio(deps) };
}

const hus = { text: 'hus', language: 'no', audioMediaId: 'm1' };

describe('WordAudio', () => {
  it("fetches the word's own recording once", async () => {
    const { audio, deps } = make();
    await expect(audio.resolve(hus)).resolves.toBe('file:///words/m1.mp3');
    await audio.resolve(hus);
    expect(deps.fetchAsset).toHaveBeenCalledTimes(1);
  });

  it("has nothing for a word without a recording: the phone's voice says it", async () => {
    const { audio, deps } = make();
    await expect(audio.resolve({ text: 'hus', language: 'no' })).resolves.toBeNull();
    expect(deps.fetchAsset).not.toHaveBeenCalled();
  });

  it('has nothing when the recording cannot be had', async () => {
    const { audio } = make({
      fetchAsset: jest.fn(async () => {
        throw new Error('403');
      }),
    });
    await expect(audio.resolve(hus)).resolves.toBeNull();
  });

  it('without the network gives the kept file, or nothing', async () => {
    const { audio, deps } = make();
    await expect(audio.resolve(hus, false)).resolves.toBeNull();
    expect(deps.fetchAsset).not.toHaveBeenCalled();
    await audio.resolve(hus);
    await expect(audio.resolve(hus, false)).resolves.toBe('file:///words/m1.mp3');
  });

  it('forgets everything on clear', async () => {
    const { audio, disk } = make();
    await audio.resolve(hus);
    await audio.clear();
    expect(disk.size).toBe(0);
    await expect(audio.resolve(hus, false)).resolves.toBeNull();
  });
});
