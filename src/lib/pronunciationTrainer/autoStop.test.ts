import { createAutoStop, MAX_TAKE_MS, NO_SPEECH_MS, SILENCE_AFTER_SPEECH_MS, type AutoStopVerdict } from './autoStop';

const STEP = 90;

/** Feeds `segments` of a level at the recorder's pace; the verdict of each reading, and when the first non-`go` came. */
function play(segments: Array<{ ms: number; level: number }>) {
  const auto = createAutoStop();
  let at = 0;
  for (const { ms, level } of segments) {
    const end = at + ms;
    for (; at < end; at += STEP) {
      const verdict: AutoStopVerdict = auto.feed(level, at);
      if (verdict !== 'go') return { verdict, atMs: at };
    }
  }
  return { verdict: 'go' as const, atMs: at };
}

describe('createAutoStop (plan 95, step 13a)', () => {
  it('stops after the word once it has been quiet for a while', () => {
    const r = play([
      { ms: 600, level: 0.1 },
      { ms: 500, level: 0.7 },
      { ms: 3_000, level: 0.1 },
    ]);
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeGreaterThanOrEqual(1_100 + SILENCE_AFTER_SPEECH_MS - STEP);
    expect(r.atMs).toBeLessThan(1_100 + SILENCE_AFTER_SPEECH_MS + 2 * STEP);
  });

  it('does not stop on the pause inside a word', () => {
    const r = play([
      { ms: 400, level: 0.1 },
      { ms: 300, level: 0.7 },
      { ms: 200, level: 0.1 }, // the closure of «kk»
      { ms: 200, level: 0.6 },
      { ms: 400, level: 0.1 },
    ]);
    expect(r.verdict).toBe('go');
  });

  it('gives up on a take with no voice, and says it was silent', () => {
    const r = play([{ ms: NO_SPEECH_MS + 500, level: 0.1 }]);
    expect(r).toEqual({ verdict: 'silent', atMs: expect.any(Number) });
    expect(r.atMs).toBeGreaterThanOrEqual(NO_SPEECH_MS);
  });

  it('takes steady noise for noise, however loud, and a knock for no voice', () => {
    expect(play([{ ms: NO_SPEECH_MS + 500, level: 0.45 }]).verdict).toBe('silent');
    expect(
      play([
        { ms: 1_000, level: 0.1 },
        { ms: 90, level: 0.9 },
        { ms: NO_SPEECH_MS, level: 0.1 },
      ]).verdict,
    ).toBe('silent');
  });

  it('hears a learner who speaks at once, over a noisy room', () => {
    const r = play([
      { ms: 100, level: 0.3 },
      { ms: 700, level: 0.8 },
      { ms: 2_000, level: 0.3 },
    ]);
    expect(r.verdict).toBe('stop');
  });

  it('stops a take that never goes quiet', () => {
    const r = play([
      { ms: 300, level: 0.1 },
      { ms: MAX_TAKE_MS, level: 0.8 },
    ]);
    expect(r).toEqual({ verdict: 'stop', atMs: expect.any(Number) });
    expect(r.atMs).toBeGreaterThanOrEqual(MAX_TAKE_MS);
  });
});
