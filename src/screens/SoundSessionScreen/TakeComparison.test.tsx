import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { FeedbackWord } from '../../api/precheck';
import type { WaveSound, WaveSoundFactory } from '../../hooks/useWavePlayer';
import { DualWave } from '../../components/pronunciation/DualWave';
import { rememberWordView, resetWordView } from '../../lib/pronunciationTrainer/wordView';
import { TakeComparison } from './TakeComparison';
import type { WordReference } from './useWordClips';

jest.mock('react-native-sound', () => {
  function Sound() {}
  Sound.setCategory = () => undefined;
  return Sound;
});
jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'uk' }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));

const reference: WordReference = {
  status: 'ok',
  word: 'kyss',
  clipUrl: 'https://media/kyss.wav',
  durationMs: 600,
  peaks: [0.1, 0.8, 0.4],
  sounds: [
    { symbol: 'ç', startMs: 100, durationMs: 120 },
    { symbol: 'y', startMs: 220, durationMs: 150 },
  ],
  tone: null,
};

const words: FeedbackWord[] = [
  { text: 'Nå', passageIndex: 0, accuracy: 90, startMs: 100, endMs: 300, phonemes: [] },
  {
    text: 'kyss',
    passageIndex: 3,
    accuracy: 50,
    startMs: 1200,
    endMs: 1700,
    phonemes: [
      { symbol: 'ç', accuracy: 30, startMs: 1200, durationMs: 150 },
      { symbol: 'y', accuracy: 90, startMs: 1350, durationMs: 200 },
    ],
  },
];

/** Every sound loads at once; `end()` finishes the one playing. */
function fakeSounds() {
  const played: string[] = [];
  let finish: (() => void) | null = null;
  const factory: WaveSoundFactory = (url, onLoad) => {
    let at = 0;
    const sound: WaveSound = {
      play: onEnd => {
        played.push(`${url}@${at}`);
        finish = () => onEnd(true);
      },
      stop: () => undefined,
      release: () => undefined,
      setSpeed: () => undefined,
      setCurrentTime: s => (at = s),
      getCurrentTime: cb => cb(at),
      getDuration: () => 3,
    };
    onLoad(null);
    return sound;
  };
  return { factory, played, end: () => finish?.() };
}

describe('TakeComparison (plan 91, П-24)', () => {
  beforeEach(() => {
    resetWordView();
  });

  it('draws the sounds as tiles by default, grouped by syllable, and a tile opens its sound (M1)', async () => {
    const named = {
      ...reference,
      sounds: [
        { symbol: 'ç', startMs: 100, durationMs: 120, syllable: 0, atomRef: 'nb:kj' },
        { symbol: 'y', startMs: 220, durationMs: 150, syllable: 0 },
        { symbol: 's', startMs: 370, durationMs: 100, syllable: 1 },
      ],
    };
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <TakeComparison
          recording={{ path: '/cache/take-1.m4a', totalMs: 2400, peaks: new Array(24).fill(0.5), word: 'kyss' }}
          reference={named}
          words={words}
          sound={fakeSounds().factory}
        />,
      );
    });
    expect(tree.root.findAllByProps({ testID: 'dual-wave' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'sound-tiles' }).length).toBeGreaterThan(0);
    // Both views have data: the switch is there, «Sounds» chosen.
    expect(tree.root.findAllByProps({ testID: 'word-view-switch' }).length).toBeGreaterThan(0);
    const tiles = tree.root.findAll(n => n.props.testID === 'sound-tile' && typeof n.type === 'string');
    // 3 sounds of the reference + 2 of the take (the untimed one is left out).
    expect(tiles).toHaveLength(5);
    // The reference has syllables on every sound: the third starts a new one; the take has none.
    const flat = (n: ReactTestRenderer.ReactTestInstance) => JSON.stringify(n.props.style);
    expect(tiles.filter(n => flat(n).includes('"marginLeft":8'))).toHaveLength(1);
    // The tile that names its sound is a button.
    const opener = tree.root.findAll(n => n.props.accessibilityLabel === 'ç' && typeof n.props.onPress === 'function')[0]!;
    await act(async () => {
      opener.props.onPress();
    });
    // A sound the theory names opens the theory on its tab, with the card one tap away.
    expect(tree.root.findAllByProps({ testID: 'theory-close' }).length).toBeGreaterThan(0);
    act(() => tree.unmount());
  });

  it('switches to the wave and keeps the choice', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <TakeComparison
          recording={{ path: '/cache/take-1.m4a', totalMs: 2400, peaks: new Array(24).fill(0.5), word: 'kyss' }}
          reference={reference}
          words={words}
          sound={fakeSounds().factory}
        />,
      );
    });
    await act(async () => {
      tree.root.findByProps({ testID: 'word-view-wave' }).props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'dual-wave' }).length).toBeGreaterThan(0);
    act(() => tree.unmount());
  });

  it('draws the word alone over the take cut to the word, and plays the word, never one sound (1.8-130)', async () => {
    rememberWordView('wave');
    const s = fakeSounds();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <TakeComparison
          recording={{ path: '/cache/take-1.m4a', totalMs: 2400, peaks: new Array(24).fill(0.5), word: 'kyss' }}
          reference={reference}
          words={words}
          sound={s.factory}
        />,
      );
    });
    await act(async () => {
      tree.root.findByProps({ testID: 'dual-wave' }).props.onLayout({ nativeEvent: { layout: { width: 300 } } });
    });
    expect(tree.root.findAllByProps({ testID: 'wave-reference' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'wave-try' }).length).toBeGreaterThan(0);

    // The symbols are labels: no sound alone to tap.
    expect(tree.root.findAllByProps({ testID: 'sound-try-100' })).toHaveLength(0);
    expect(tree.root.findAll(n => n.props.accessibilityLabel === 'ç')).toHaveLength(0);

    // The take's wave plays the word, cut from 1100 ms (100 before it).
    const wave = tree.root.findAll(
      n => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === 'soundSession.compare.yours',
    )[0]!;
    await act(async () => {
      wave.props.onPress();
      await Promise.resolve();
    });
    expect(s.played).toEqual(['/cache/take-1.m4a@1.1']);
    act(() => tree.unmount());
  });

  it('draws the take from the verdict envelope when there is one, finer than its own peaks (1.8-107)', async () => {
    rememberWordView('wave');
    const barsOf = async (envelope: { stepMs: number; levels: number[] } | null) => {
      let tree!: ReactTestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = ReactTestRenderer.create(
          <TakeComparison
            recording={{ path: '/cache/take-1.m4a', totalMs: 2400, peaks: new Array(24).fill(0.5), word: 'kyss' }}
            reference={reference}
            words={words}
            envelope={envelope}
            sound={fakeSounds().factory}
          />,
        );
      });
      const bars = tree.root.findByType(DualWave).props.attempt.peaks.length as number;
      act(() => tree.unmount());
      return bars;
    };
    const coarse = await barsOf(null);
    expect(coarse).toBeLessThan(10);
    // The same span in 20 ms frames: five times as many.
    expect(await barsOf({ stepMs: 20, levels: new Array(120).fill(0.5) })).toBeGreaterThanOrEqual(coarse * 4);
  });

  it('says a wave plays when tapped, with a word alone or without', async () => {
    const hintOf = async (ref: WordReference | null) => {
      let tree!: ReactTestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = ReactTestRenderer.create(
          <TakeComparison
            recording={{ path: '/cache/take-1.m4a', totalMs: 2400, peaks: new Array(24).fill(0.5), word: 'kyss' }}
            reference={ref}
            words={words}
            sound={fakeSounds().factory}
          />,
        );
      });
      const texts = tree.root.findAll(n => typeof n.props.children === 'string').map(n => n.props.children as string);
      act(() => tree.unmount());
      return texts;
    };
    expect(await hintOf(null)).toContain('soundSession.compare.hint');
    expect(await hintOf(reference)).toContain('soundSession.compare.hint');
  });

  it('draws nothing with neither a take nor a word alone', () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(<TakeComparison recording={null} reference={null} words={[]} />);
    });
    expect(tree.toJSON()).toBeNull();
  });
});
