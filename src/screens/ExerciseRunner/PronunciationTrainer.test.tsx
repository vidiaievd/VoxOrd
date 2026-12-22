import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ApiError } from '../../api/client';
import type { TrainerReference, TrainerWords } from '../../api/pronunciationTrainer';
import { createMockRecorder, type MockRecorder } from '../../services/recorder';
import type { CachedReference, TrainerCache } from '../../services/trainerCache';
import type { WaveSoundFactory } from '../../hooks/useWavePlayer';
import { noReferenceKey, PronunciationTrainer } from './PronunciationTrainer';

const mockFetchWords = jest.fn();
const mockFetchReference = jest.fn();
jest.mock('../../api/pronunciationTrainer', () => ({
  fetchTrainerWords: (...a: unknown[]) => mockFetchWords(...a),
  fetchTrainerReference: (...a: unknown[]) => mockFetchReference(...a),
}));
const mockCheckSentence = jest.fn();
jest.mock('../../api/sentenceCheck', () => ({
  checkSentence: (...a: unknown[]) => mockCheckSentence(...a),
}));
const mockUpload = jest.fn();
const mockFetchAsset = jest.fn();
const mockDelete = jest.fn();
jest.mock('../../api/media', () => ({
  uploadRecording: (...a: unknown[]) => mockUpload(...a),
  fetchMediaAsset: (...a: unknown[]) => mockFetchAsset(...a),
  deleteMediaAsset: (...a: unknown[]) => mockDelete(...a),
}));
jest.mock('../../api/exercises', () => ({ isLocalAttempt: (id: string) => id.startsWith('local-') }));
let mockConnected: boolean | null = true;
jest.mock('../../hooks/useConnectivity', () => ({ useConnectivity: () => (mockConnected ? 'online' : 'offline') }));
jest.mock('react-native-sound', () => {
  function Sound() {}
  Sound.setCategory = () => undefined;
  return Sound;
});
jest.mock('../../services/trainerCache', () => ({ trainerCache: {} }));
jest.mock('./PrecheckPanel', () => {
  const { Text: MockText } = jest.requireActual('react-native');
  return { PrecheckPanel: () => <MockText>precheck-panel</MockText> };
});
jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) => (vars === undefined ? key : `${key} ${JSON.stringify(vars)}`),
    language: 'ru',
  }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../theme/colors').lightColors }),
}));

const WORDS: TrainerWords = {
  language: 'nb',
  words: [
    { itemId: 'p1', word: 'oslo', weak: true },
    { itemId: 'p1', word: 'heter', weak: false },
  ],
};
const PROMPTS = [{ id: 'p1', text: 'Jeg heter Anna og bor i Oslo.' }];

const okRef = (word: string): CachedReference => ({
  status: 'ok',
  word,
  url: `file:///docs/trainer/${word}.wav`,
  durationMs: 600,
  peaks: [0.2, 1, 0.4],
  sounds: [{ symbol: 'ʊ', startMs: 100, durationMs: 90 }],
  tone: 2,
});

/** A cache that hands the server's answer through and remembers nothing, unless told. */
function fakeCache(kept: Record<string, CachedReference> = {}, keptWords: TrainerWords | null = null) {
  return {
    words: jest.fn(async () => keptWords),
    keepWords: jest.fn(async () => undefined),
    lookup: jest.fn(async (_lang: string, word: string) => kept[word] ?? null),
    reference: jest.fn(async (_lang: string, word: string, fetch: () => Promise<TrainerReference>) => {
      const answer = await fetch();
      return answer.status === 'none' ? answer : okRef(word);
    }),
  } as unknown as TrainerCache & { reference: jest.Mock; lookup: jest.Mock };
}

const sounds: string[] = [];
const sound: WaveSoundFactory = (url, onLoad) => {
  sounds.push(url);
  onLoad(null);
  return {
    play: () => undefined,
    stop: () => undefined,
    release: () => undefined,
    setSpeed: () => undefined,
    setCurrentTime: () => undefined,
    getCurrentTime: cb => cb(0),
    getDuration: () => 0.6,
  };
};

const texts = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root
    .findAllByType(Text)
    .map(t => [t.props.children].flat().join(''))
    .join('\n');

/** Every pressable with this label (a composite and its host both answer). */
const buttons = (r: ReactTestRenderer.ReactTestRenderer, label: string) =>
  r.root.findAll(n => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === label);

async function press(r: ReactTestRenderer.ReactTestRenderer, label: string) {
  const b = buttons(r, label)[0];
  if (b === undefined) throw new Error(`no button ${label} in\n${texts(r)}`);
  await act(async () => {
    b.props.onPress();
  });
}

/** Every screen of a test, unmounted after it: a playing wave polls its player on a timer. */
const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function mount(cache: TrainerCache, mic: MockRecorder = createMockRecorder(), attemptId = 'att-1') {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(
      <PronunciationTrainer
        exerciseId="ex-1"
        attemptId={attemptId}
        prompts={PROMPTS}
        createPort={() => mic}
        onClose={jest.fn()}
        cache={cache}
        sound={sound}
      />,
    );
  });
  mounted.push(r);
  return r;
}

const K = 'exerciseRunner.readAloud.trainer';

describe('PronunciationTrainer', () => {
  afterEach(() => {
    act(() => mounted.splice(0).forEach(r => r.unmount()));
  });

  beforeEach(() => {
    jest.clearAllMocks();
    sounds.length = 0;
    mockConnected = true;
    mockFetchWords.mockResolvedValue(WORDS);
    mockFetchReference.mockImplementation(async (_e, _a, _i, word: string) => ({ status: 'ok', word }));
    mockUpload.mockResolvedValue({ assetId: 'asset-1' });
    mockFetchAsset.mockResolvedValue({ id: 'asset-1', status: 'READY', peaks: new Array(100).fill(0.5), durationMs: 2000 });
    mockDelete.mockResolvedValue(undefined);
  });

  it('opens on the weak word, written as in the text, and plays its reference', async () => {
    const cache = fakeCache();
    const r = await mount(cache);
    expect(cache.keepWords).toHaveBeenCalledWith('ex-1', WORDS);
    const shown = texts(r);
    expect(shown).toContain('Oslo');
    expect(shown).toContain(`${K}.weak`);
    expect(shown).toContain(`${K}.position {"n":1,"total":2}`);
    expect(mockFetchReference).toHaveBeenCalledWith('ex-1', 'att-1', 'p1', 'oslo');

    await press(r, `${K}.listen`);
    expect(sounds).toEqual(['file:///docs/trainer/oslo.wav']);
    expect(r.root.findAllByProps({ testID: 'wave-reference' }).length).toBeGreaterThan(0);
  });

  it('says why a word has no reference and still lets the learner say it', async () => {
    mockFetchReference.mockResolvedValue({ status: 'none', word: 'heter', reason: 'tone_mismatch', tone: 2 });
    const r = await mount(fakeCache());
    const shown = texts(r);
    expect(shown).toContain(`${K}.noRefTone`);
    expect(buttons(r, `${K}.listen`)).toHaveLength(0);
    expect(buttons(r, `${K}.say`).length).toBeGreaterThan(0);
  });

  it('hears a try as the word alone, deletes it, and draws it beside the reference', async () => {
    mockCheckSentence.mockResolvedValue({
      courseId: null,
      selfCheck: null,
      reading: null,
      remaining: null,
      ai: { status: 'ok' },
      feedback: {
        summary: '',
        items: [],
        words: [
          {
            text: 'Oslo',
            passageIndex: 0,
            accuracy: 48,
            startMs: 700,
            endMs: 1300,
            phonemes: [{ symbol: 'ʊ', accuracy: 30, startMs: 760, durationMs: 120 }],
          },
        ],
      },
    });
    const mic = createMockRecorder();
    const r = await mount(fakeCache(), mic);

    await press(r, `${K}.say`);
    expect(mic.recording).toBe(true);
    await press(r, `${K}.stop`);

    expect(mockUpload).toHaveBeenCalledWith(expect.objectContaining({ attemptId: 'att-1', path: '/cache/take-1.m4a' }));
    expect(mockCheckSentence).toHaveBeenCalledWith('ex-1', 'att-1', {
      itemId: 'p1',
      sentence: 'Oslo',
      recordingAssetId: 'asset-1',
      explanationLanguage: 'ru',
    });
    expect(mockDelete).toHaveBeenCalledWith('asset-1');
    expect(r.root.findAllByProps({ testID: 'wave-try' }).length).toBeGreaterThan(0);
    expect(texts(r)).toContain(`${K}.score {"score":48}`);

    // The try plays the word's stretch of the file on this phone.
    await press(r, `${K}.yours`);
    expect(sounds).toContain('/cache/take-1.m4a');
  });

  it('marks a word weak when this visit heard it unclear', async () => {
    mockCheckSentence.mockResolvedValue({
      courseId: null,
      selfCheck: null,
      reading: null,
      remaining: null,
      ai: { status: 'ok' },
      feedback: { summary: '', items: [], words: [{ text: 'heter', passageIndex: 0, accuracy: 40, startMs: 100, endMs: 500 }] },
    });
    const r = await mount(fakeCache());
    await press(r, `${K}.next`);
    expect(texts(r)).not.toContain(`${K}.weak`);
    await press(r, `${K}.say`);
    await press(r, `${K}.stop`);
    expect(texts(r)).toContain(`${K}.weak`);
  });

  it('says the word was not found and makes no remark when the model did not hear it', async () => {
    mockCheckSentence.mockResolvedValue({
      courseId: null,
      selfCheck: null,
      reading: null,
      remaining: null,
      ai: { status: 'ok' },
      feedback: { summary: '', items: [], words: [] },
    });
    const r = await mount(fakeCache());
    await press(r, `${K}.say`);
    await press(r, `${K}.stop`);
    const shown = texts(r);
    expect(shown).toContain(`${K}.notTimed`);
    // «No remarks — it reads well» would be said about a word nobody measured.
    expect(shown).not.toContain('precheck-panel');
    expect(r.root.findAllByProps({ testID: 'wave-try' }).length).toBeGreaterThan(0);
  });

  it('keeps the AI panel when the word was heard', async () => {
    mockCheckSentence.mockResolvedValue({
      courseId: null,
      selfCheck: null,
      reading: null,
      remaining: null,
      ai: { status: 'ok' },
      feedback: { summary: '', items: [], words: [{ text: 'Oslo', passageIndex: 0, accuracy: 90, startMs: 100, endMs: 500 }] },
    });
    const r = await mount(fakeCache());
    await press(r, `${K}.say`);
    await press(r, `${K}.stop`);
    expect(texts(r)).toContain('precheck-panel');
    expect(texts(r)).not.toContain(`${K}.notTimed`);
  });

  describe('stops by itself (step 13a)', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    /** Lets the screen's level timer run `ms` with the microphone at `level`. */
    async function hear(mic: MockRecorder, level: number, ms: number) {
      mic.setLevel(level);
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
    }

    const okWord = {
      courseId: null,
      selfCheck: null,
      reading: null,
      remaining: null,
      ai: { status: 'ok' },
      feedback: { summary: '', items: [], words: [{ text: 'Oslo', passageIndex: 0, accuracy: 90, startMs: 100, endMs: 500 }] },
    };

    it('sends the try once the word is said and the room is quiet again', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      mockCheckSentence.mockResolvedValue(okWord);
      const mic = createMockRecorder();
      const r = await mount(fakeCache(), mic);
      await press(r, `${K}.say`);
      await hear(mic, 0.1, 450);
      await hear(mic, 0.8, 500);
      expect(mockUpload).not.toHaveBeenCalled();
      await hear(mic, 0.1, 1_000);
      jest.useRealTimers();
      await act(async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      });
      expect(mic.calls).toContain('stop');
      expect(mockUpload).toHaveBeenCalledTimes(1);
      expect(mockCheckSentence).toHaveBeenCalledTimes(1);
    });

    it('throws a try with no voice away unsent, and says nothing was heard', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      const mic = createMockRecorder();
      const r = await mount(fakeCache(), mic);
      await press(r, `${K}.say`);
      await hear(mic, 0.1, 7_500);
      expect(mic.calls).toContain('cancel');
      expect(mic.recording).toBe(false);
      expect(mockUpload).not.toHaveBeenCalled();
      expect(texts(r)).toContain(`${K}.nothingHeard`);
      expect(buttons(r, `${K}.say`).length).toBeGreaterThan(0);
    });
  });

  it('says nothing was heard when the server found no voice in the try', async () => {
    mockCheckSentence.mockResolvedValue({
      courseId: null,
      selfCheck: null,
      reading: null,
      remaining: null,
      ai: { status: 'refused', reason: 'no_speech' },
      feedback: null,
    });
    const r = await mount(fakeCache());
    await press(r, `${K}.say`);
    await press(r, `${K}.stop`);
    expect(texts(r)).toContain(`${K}.nothingHeard`);
    expect(texts(r)).not.toContain('precheck-panel');
    expect(mockDelete).toHaveBeenCalledWith('asset-1');
  });

  it('takes «Say it» away once the work is handed in, and keeps the take deleted', async () => {
    mockCheckSentence.mockRejectedValue(new ApiError({ message: 'x', status: 409 }));
    const r = await mount(fakeCache());
    await press(r, `${K}.say`);
    await press(r, `${K}.stop`);
    expect(texts(r)).toContain(`${K}.closed`);
    expect(mockDelete).toHaveBeenCalledWith('asset-1');
  });

  it('works offline from what the phone kept: listening yes, saying no', async () => {
    mockConnected = false;
    mockFetchWords.mockRejectedValue(new ApiError({ message: 'offline', status: null }));
    const cache = fakeCache({ oslo: okRef('oslo') }, WORDS);
    const r = await mount(cache);
    expect(mockFetchReference).not.toHaveBeenCalled();
    expect(cache.lookup).toHaveBeenCalledWith('nb', 'oslo');
    const shown = texts(r);
    expect(shown).toContain(`${K}.offline`);
    expect(buttons(r, `${K}.say`)).toHaveLength(0);
    await press(r, `${K}.listen`);
    expect(sounds).toEqual(['file:///docs/trainer/oslo.wav']);
  });

  it('says it needs the network the first time', async () => {
    mockConnected = false;
    mockFetchWords.mockRejectedValue(new ApiError({ message: 'offline', status: null }));
    const r = await mount(fakeCache());
    expect(texts(r)).toContain(`${K}.offlineNoWords`);
  });

  it('opens an attempt made offline from the kept words without asking the server', async () => {
    const r = await mount(fakeCache({}, WORDS), createMockRecorder(), 'local-1');
    expect(mockFetchWords).not.toHaveBeenCalled();
    expect(texts(r)).toContain('Oslo');
    expect(texts(r)).toContain(`${K}.offlineNoRef`);
  });

  it('names the reasons for no reference', () => {
    expect(noReferenceKey('tone_unsure')).toBe(`${K}.noRefTone`);
    expect(noReferenceKey('not_in_lexicon')).toBe(`${K}.noRefLexicon`);
    expect(noReferenceKey('tone_ambiguous')).toBe(`${K}.noRefAmbiguous`);
    expect(noReferenceKey('not_a_word')).toBe(`${K}.noRef`);
  });
});
