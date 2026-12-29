import { createPhoneVoice, FETCH_WAIT_MS, WordPlayer, type WordPlayerDeps } from './wordPlayer';

jest.mock('react-native-blob-util', () => ({ fs: { dirs: { DocumentDir: '/docs' } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => undefined }),
}));
jest.mock('./connectivity', () => ({ connectivity: { getState: () => 'online' } }));
jest.mock('react-native-tts', () => ({}));
jest.mock('react-native-sound', () => {
  const Sound = function () {};
  Sound.setCategory = () => undefined;
  return Sound;
});

function make(over: Partial<WordPlayerDeps> = {}) {
  const clips = {
    play: jest.fn(async () => 'played' as const),
    sequence: jest.fn(),
    stop: jest.fn(),
    current: () => null,
    subscribe: () => () => undefined,
  };
  const phone = { speak: jest.fn(), stop: jest.fn() };
  const deps: WordPlayerDeps = {
    resolve: jest.fn(async source => `file:///${source.text}.mp3`),
    clips,
    phone,
    isOffline: () => false,
    ...over,
  };
  return { player: new WordPlayer(deps), deps, clips, phone };
}

const hus = { text: 'hus', language: 'no' };

describe('WordPlayer', () => {
  it('plays the file', async () => {
    const { player, clips, phone } = make();
    await player.say(hus);
    expect(clips.play).toHaveBeenCalledWith({ id: 'file:///hus.mp3', url: 'file:///hus.mp3' });
    expect(phone.speak).not.toHaveBeenCalled();
  });

  it("uses the phone's voice with no network and no file", async () => {
    const resolve = jest.fn(async () => null);
    const { player, phone } = make({ resolve, isOffline: () => true });
    await player.say(hus);
    expect(resolve).toHaveBeenCalledWith(hus, false);
    expect(phone.speak).toHaveBeenCalledWith('hus', 'no-NO');
  });

  it('says only the later of two words asked for in a row', async () => {
    const { player, clips } = make();
    const first = player.say(hus);
    const second = player.say({ text: 'bil', language: 'no' });
    await Promise.all([first, second]);
    expect(clips.play).toHaveBeenCalledTimes(1);
    expect(clips.play).toHaveBeenCalledWith({ id: 'file:///bil.mp3', url: 'file:///bil.mp3' });
  });

  it('does not say a word stopped while its file was on the way', async () => {
    const { player, clips, phone } = make();
    const said = player.say(hus);
    player.stop();
    await said;
    expect(clips.play).not.toHaveBeenCalled();
    expect(phone.speak).not.toHaveBeenCalled();
  });

  it("does not wait long for a slow file: the phone's voice answers", async () => {
    jest.useFakeTimers();
    const { player, phone } = make({ resolve: () => new Promise(() => undefined) });
    const said = player.say(hus);
    jest.advanceTimersByTime(FETCH_WAIT_MS);
    await said;
    expect(phone.speak).toHaveBeenCalledWith('hus', 'no-NO');
    jest.useRealTimers();
  });
});

describe("the phone's voice", () => {
  it('stays silent when stopped while the engine changes its language', async () => {
    let ready!: () => void;
    const engine = {
      setDefaultLanguage: jest.fn(() => new Promise<void>(r => (ready = r))),
      speak: jest.fn(),
      stop: jest.fn(),
    };
    const voice = createPhoneVoice(engine);
    voice.speak('hus', 'no-NO');
    voice.stop();
    ready();
    await new Promise<void>(r => setImmediate(r));
    expect(engine.speak).not.toHaveBeenCalled();

    voice.speak('bil', 'no-NO');
    ready();
    await new Promise<void>(r => setImmediate(r));
    expect(engine.speak).toHaveBeenCalledWith('bil');
  });
});
