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
      remove: async path => void disk.delete(path),
    },
    fetchAsset: jest.fn(async id => ({ id, mimeType: 'audio/mpeg', url: `https://media/${id}` })),
    synthesize: jest.fn(async () => ({ url: 'https://public/tts/piper/abc.mp3' })),
    readIndex: async () => index,
    writeIndex: async raw => void (index = raw),
    ...over,
  };
  return { deps, disk, audio: new WordAudio(deps) };
}

describe('WordAudio', () => {
  it("takes the word's own recording first", async () => {
    const { audio, deps } = make();
    await expect(audio.resolve({ text: 'hus', language: 'no', audioMediaId: 'm1' })).resolves.toBe(
      'file:///words/m1.mp3',
    );
    expect(deps.synthesize).not.toHaveBeenCalled();
  });

  it("falls to the platform's voice when the recording cannot be had", async () => {
    const { audio, deps } = make({
      fetchAsset: jest.fn(async () => {
        throw new Error('403');
      }),
    });
    await expect(audio.resolve({ text: 'hus', language: 'no', audioMediaId: 'm1' })).resolves.toBe(
      'file:///words/abc.mp3',
    );
    expect(deps.synthesize).toHaveBeenCalledWith('hus', 'nb');
  });

  it('sends the voice only what is said, and fetches it once', async () => {
    const { audio, deps } = make();
    await audio.resolve({ text: 'passe på ...', language: 'nb' });
    await audio.resolve({ text: 'passe på ...', language: 'nb' });
    expect(deps.synthesize).toHaveBeenCalledTimes(1);
    expect(deps.synthesize).toHaveBeenCalledWith('passe på', 'nb');
  });

  it('without the network gives the kept file, or nothing', async () => {
    const { audio, deps } = make();
    await expect(audio.resolve({ text: 'hus', language: 'nb' }, false)).resolves.toBeNull();
    expect(deps.synthesize).not.toHaveBeenCalled();
    await audio.resolve({ text: 'hus', language: 'nb' });
    await expect(audio.resolve({ text: 'hus', language: 'nb' }, false)).resolves.toBe(
      'file:///words/abc.mp3',
    );
  });

  it('does not ask again for a text the platform refused', async () => {
    const synthesize = jest.fn(async () => {
      throw Object.assign(new Error('LANGUAGE_NOT_SUPPORTED'), { status: 422 });
    });
    const { audio } = make({ synthesize });
    await audio.resolve({ text: 'Haus', language: 'de' });
    await audio.resolve({ text: 'Haus', language: 'de' });
    expect(synthesize).toHaveBeenCalledTimes(1);
  });

  it('forgets everything on clear', async () => {
    const { audio, disk } = make();
    await audio.resolve({ text: 'hus', language: 'nb' });
    await audio.clear();
    expect(disk.size).toBe(0);
    await expect(audio.resolve({ text: 'hus', language: 'nb' }, false)).resolves.toBeNull();
  });
});
