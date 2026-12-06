import type { FeedbackWord } from '../../api/precheck';
import {
  cursorAt,
  heardWord,
  LEAD_MS,
  matchingMark,
  normalise,
  referenceMarks,
  sharedScaleMs,
  slicePeaks,
  SOUND_PAD_MS,
  soundSpan,
  TAIL_MS,
  type SoundMark,
} from './waves';

const word = (over: Partial<FeedbackWord> = {}): FeedbackWord => ({
  text: 'Takk',
  passageIndex: 0,
  accuracy: 72,
  startMs: 900,
  endMs: 1400,
  phonemes: [
    { symbol: 't', accuracy: 90, startMs: 900, durationMs: 80 },
    { symbol: 'ɑ', accuracy: 40, startMs: 980, durationMs: 120 },
    { symbol: 'k', accuracy: null, startMs: null, durationMs: null },
  ],
  ...over,
});

describe('heardWord', () => {
  it('cuts the try to the word with the reference’s margins and moves sounds onto that clock', () => {
    const heard = heardWord([word()], 'takk', 3000);
    expect(heard?.span).toEqual({ fromMs: 900 - LEAD_MS, toMs: 1400 + TAIL_MS });
    expect(heard?.accuracy).toBe(72);
    // An untimed sound is left out; a sound below 60 is weak.
    expect(heard?.marks).toEqual([
      { symbol: 't', atMs: LEAD_MS, durationMs: 80, weak: false },
      { symbol: 'ɑ', atMs: LEAD_MS + 80, durationMs: 120, weak: true },
    ]);
  });

  it('never runs past either end of the recording', () => {
    expect(heardWord([word({ startMs: 30, endMs: 500 })], 'takk', 560)?.span).toEqual({ fromMs: 0, toMs: 560 });
  });

  it('takes the only timed word when Azure heard another spelling', () => {
    expect(heardWord([word({ text: 'tak' })], 'takk', 3000)).not.toBeNull();
    expect(heardWord([word({ text: 'tak' }), word({ text: 'du' })], 'takk', 3000)).toBeNull();
  });

  it('is null when nothing was timed', () => {
    expect(heardWord([{ text: 'takk', passageIndex: 0, accuracy: 70 }], 'takk', 3000)).toBeNull();
  });
});

describe('slicePeaks', () => {
  it('keeps the points whose centre falls inside the stretch', () => {
    // 10 points over 1000 ms: centres at 50, 150, … 950.
    const peaks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(slicePeaks(peaks, 1000, { fromMs: 200, toMs: 500 })).toEqual([2, 3, 4]);
  });

  it('keeps one point of a stretch narrower than a point', () => {
    expect(slicePeaks([0, 1, 2, 3], 400, { fromMs: 210, toMs: 230 })).toEqual([2]);
  });

  it('is empty without peaks', () => {
    expect(slicePeaks([], 1000, { fromMs: 0, toMs: 100 })).toEqual([]);
  });
});

describe('the grid', () => {
  it('is as wide as the longer wave', () => {
    expect(sharedScaleMs(620, 840)).toBe(840);
    expect(sharedScaleMs(620, undefined)).toBe(620);
    expect(sharedScaleMs(null, undefined)).toBe(1);
  });

  it('draws the loudest point full height', () => {
    expect(normalise([0.1, 0.2, 0.4])).toEqual([0.25, 0.5, 1]);
    expect(normalise([0, 0])).toEqual([0, 0]);
  });

  it('marks the reference’s sounds, none of them weak', () => {
    expect(referenceMarks([{ symbol: 'k', startMs: 100, durationMs: 60 }])).toEqual([
      { symbol: 'k', atMs: 100, durationMs: 60, weak: false },
    ]);
    expect(referenceMarks(null)).toEqual([]);
  });
});

describe('cursorAt', () => {
  it('moves on from the last poll at the playback speed and stops at the end', () => {
    expect(cursorAt(200, 1000, 1100, 1, 900)).toBe(300);
    expect(cursorAt(200, 1000, 1100, 0.75, 900)).toBe(275);
    expect(cursorAt(800, 1000, 1400, 1, 900)).toBe(900);
  });
});

describe('a sound in both waves (plan 91, П-24)', () => {
  const m = (symbol: string, atMs: number): SoundMark => ({ symbol, atMs, durationMs: 80, weak: false });

  it('pairs sounds by place when both waves name the same sounds', () => {
    const ref = [m('t', 0), m('ɑ', 80), m('k', 200)];
    const mine = [m('t', 100), m('ɑ', 190), m('k', 400)];
    expect(matchingMark(mine, mine[2]!, ref)).toBe(ref[2]);
  });

  it('pairs a repeated sound by its count when the waves differ', () => {
    const ref = [m('e', 0), m('l', 80), m('e', 160)];
    const mine = [m('e', 0), m('e', 120)];
    expect(matchingMark(mine, mine[1]!, ref)).toBe(ref[2]);
    expect(matchingMark(ref, ref[1]!, mine)).toBeNull();
  });

  it('widens a sound to be heard, inside its wave', () => {
    expect(soundSpan(m('ɑ', 200), 1000, 600)).toEqual({ fromMs: 1200 - SOUND_PAD_MS, toMs: 1280 + SOUND_PAD_MS });
    expect(soundSpan(m('t', 10), 0, 120)).toEqual({ fromMs: 0, toMs: 120 });
  });
});
