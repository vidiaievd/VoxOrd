import type { FeedbackWord } from '../api/precheck';
import { scoreOf } from './wordScore';

const word = (text: string, accuracy: number | null, sounds: [string, number][] = []): FeedbackWord => ({
  text,
  passageIndex: 0,
  accuracy,
  phonemes: sounds.map(([symbol, a]) => ({ symbol, accuracy: a, startMs: 0, durationMs: 50 })),
});

describe('scoreOf', () => {
  it('scores a word and names its weakest unclear sound', () => {
    expect(scoreOf('kjøre', [word('kjøre', 54, [['ç', 20], ['', 5], ['øː', 45], ['r', 90]])])).toEqual({
      score: 54,
      words: [{ text: 'kjøre', score: 54, weak: true }],
      weakSound: 'ç',
      weak: true,
    });
  });

  it('names no sound when every one was clear', () => {
    expect(scoreOf('hus', [word('Hus', 91, [['h', 88]])])).toMatchObject({ score: 91, weakSound: null, weak: false });
  });

  it('averages an expression and marks its weak words', () => {
    const said = scoreOf('passe på', [word('passe', 90), word('på', 40, [['oː', 30]])]);
    expect(said).toMatchObject({ score: 65, weak: true, weakSound: 'oː' });
    expect(said!.words.map(w => w.weak)).toEqual([false, true]);
  });

  it('counts a word of the expression that was not said as 0', () => {
    expect(scoreOf('passe på', [word('passe', 90)])).toMatchObject({ score: 45, weak: true, weakSound: null });
  });

  it('does not count the article said with the word', () => {
    expect(scoreOf('stilling', [word('en', 10), word('stilling', 88)])).toMatchObject({ score: 88, weak: false });
  });

  it('takes a word said twice in an expression one time each', () => {
    expect(scoreOf('mer og mer', [word('mer', 80), word('og', 80), word('mer', 20)])!.words.map(w => w.score)).toEqual([80, 80, 20]);
  });

  it('is no score at all when nothing of the word was measured', () => {
    expect(scoreOf('hus', [])).toBeNull();
    expect(scoreOf('hus', [word('hus', null)])).toBeNull();
    expect(scoreOf('hus', [word('bil', 80)])).toBeNull();
  });
});
