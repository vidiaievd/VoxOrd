import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { FeedbackWord } from '../../api/precheck';
import type { WaveSound, WaveSoundFactory } from '../../hooks/useWavePlayer';
import { DualWave } from '../../components/pronunciation/DualWave';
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
  it('draws the word alone over the take cut to the word, and plays a sound in both', async () => {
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

    // The take's «ç» — cut from 1100 ms (100 before the word), so it sits at 100 ms on its wave.
    await act(async () => {
      tree.root.findByProps({ testID: 'sound-try-100' }).props.onPress();
      await Promise.resolve();
    });
    // The reference's «ç» first (100 − 60 ms pad)…
    expect(s.played).toEqual(['https://media/kyss.wav@0.04']);
    await act(async () => {
      s.end();
      await Promise.resolve();
    });
    // …then the take's (1200 − 60 ms).
    expect(s.played).toEqual(['https://media/kyss.wav@0.04', '/cache/take-1.m4a@1.14']);
    act(() => tree.unmount());
  });

  it('draws the take from the verdict envelope when there is one, finer than its own peaks (1.8-107)', async () => {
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

  it('without a word alone, the hint promises a sound in the take only', async () => {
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
    expect(await hintOf(null)).toContain('soundSession.compare.hintSoundsMine');
    expect(await hintOf(reference)).toContain('soundSession.compare.hintSounds');
  });

  it('draws nothing with neither a take nor a word alone', () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(<TakeComparison recording={null} reference={null} words={[]} />);
    });
    expect(tree.toJSON()).toBeNull();
  });
});
