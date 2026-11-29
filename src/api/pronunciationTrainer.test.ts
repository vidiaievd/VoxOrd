import { parseTrainerReference, parseTrainerWords } from './pronunciationTrainer';
import { parseFeedback } from './precheck';

describe('the trainer answers', () => {
  it('reads the words, dropping what it cannot read', () => {
    expect(
      parseTrainerWords({
        attemptId: 'a',
        language: 'nb',
        words: [
          { itemId: 'p1', word: 'takk', positions: [0], weak: true },
          { itemId: 'p1', word: '' },
          { word: 'x' },
          { itemId: 'p2', word: 'oslo', positions: [3] },
        ],
        weakFrom: null,
      }),
    ).toEqual({
      language: 'nb',
      words: [
        { itemId: 'p1', word: 'takk', weak: true },
        { itemId: 'p2', word: 'oslo', weak: false },
      ],
    });
    expect(parseTrainerWords({ words: [] })).toBeNull();
  });

  it('reads a reference, and none with its reason', () => {
    expect(
      parseTrainerReference({
        status: 'ok',
        word: 'takk',
        voice: 'nb-NO-FinnNeural',
        clipUrl: 'https://minio/x.wav?sig',
        durationMs: 520,
        peaks: [0.1, 1],
        sounds: [{ symbol: 't', startMs: 100, durationMs: 60 }],
        tone: null,
      }),
    ).toEqual({
      status: 'ok',
      word: 'takk',
      clipUrl: 'https://minio/x.wav?sig',
      durationMs: 520,
      peaks: [0.1, 1],
      sounds: [{ symbol: 't', startMs: 100, durationMs: 60 }],
      tone: null,
    });
    expect(parseTrainerReference({ status: 'none', word: 'heter', reason: 'tone_mismatch', tone: 2 })).toEqual({
      status: 'none',
      word: 'heter',
      reason: 'tone_mismatch',
      tone: 2,
    });
  });

  it('drops all sounds of a reference when one is unreadable, and refuses a reference without a clip', () => {
    const ref = parseTrainerReference({
      status: 'ok',
      word: 'takk',
      clipUrl: 'u',
      durationMs: 500,
      peaks: [],
      sounds: [{ symbol: 't', startMs: 0, durationMs: 50 }, { symbol: 'a' }],
      tone: null,
    });
    expect(ref?.status === 'ok' && ref.sounds).toBeNull();
    expect(parseTrainerReference({ status: 'ok', word: 'takk', durationMs: 500 })).toBeNull();
  });

  it('keeps the times of a heard word and its sounds (plan 95, step 3)', () => {
    const feedback = parseFeedback({
      summary: '',
      items: [],
      words: [
        {
          text: 'takk',
          accuracy: 70,
          startMs: 900,
          endMs: 1400,
          phonemes: [{ symbol: 't', accuracy: 90, startMs: 900, durationMs: 80 }, { accuracy: 3 }],
        },
        { text: 'du', startMs: 500 },
      ],
    });
    expect(feedback?.words).toEqual([
      {
        text: 'takk',
        passageIndex: null,
        accuracy: 70,
        startMs: 900,
        endMs: 1400,
        phonemes: [{ symbol: 't', accuracy: 90, startMs: 900, durationMs: 80 }],
      },
      { text: 'du', passageIndex: null, accuracy: null },
    ]);
  });
});
