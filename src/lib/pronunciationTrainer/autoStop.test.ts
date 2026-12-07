import { CALIBRATE_MAX_MS, createAutoStop, FRAME_TIMING, MAX_TAKE_MS, NO_SPEECH_MS, SILENCE_AFTER_SPEECH_MS, type AutoStopVerdict } from './autoStop';

const STEP = 90;

/** Feeds `segments` of a level at the recorder's pace; the verdict of each reading, and when the first non-`go` came. */
function play(segments: Array<{ ms: number; level: number }>, auto = createAutoStop()) {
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

describe('createAutoStop with the session frame (plan 91, П-24)', () => {
  it('waits out the pause before the word of a carrier frame', () => {
    const r = play(
      [
        { ms: 400, level: 0.1 },
        { ms: 700, level: 0.7 }, // «Nå sier jeg»
        { ms: 1_100, level: 0.1 }, // the learner looks at the word
        { ms: 900, level: 0.7 }, // «… igjen»
        { ms: 1_000, level: 0.1 },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('go');
  });

  it('stops once the frame is over and the room is quiet', () => {
    const r = play(
      [
        { ms: 400, level: 0.1 },
        { ms: 2_000, level: 0.7 },
        { ms: 3_000, level: 0.1 },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeGreaterThanOrEqual(2_400 + FRAME_TIMING.silenceAfterSpeechMs - 90);
  });

  it('says when voice has been heard', () => {
    const auto = createAutoStop(FRAME_TIMING);
    play([{ ms: 600, level: 0.1 }], auto);
    expect(auto.heard()).toBe(false);
    auto.feed(0.8, 700);
    auto.feed(0.8, 790);
    auto.feed(0.8, 880);
    expect(auto.heard()).toBe(true);
  });
});

describe('createAutoStop over a room with noise (plan 91, 1.8-124)', () => {
  /** A room that never reads the same twice: `base` ± 0.03. */
  const room = (ms: number, base: number) =>
    Array.from({ length: Math.ceil(ms / STEP) }, (_, i) => ({ ms: STEP, level: base + (i % 3 - 1) * 0.03 }));

  it('does not take the meter’s first zeros for the room', () => {
    const r = play(
      [
        { ms: 180, level: 0 }, // the meter has not spoken yet; Android's first amplitude is 0
        ...room(400, 0.35),
        { ms: 1_500, level: 0.75 }, // a quiet voice, 16 dB over the room
        ...room(FRAME_TIMING.maxTakeMs, 0.35),
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeLessThan(2_080 + FRAME_TIMING.silenceAfterSpeechMs + 3 * STEP);
  });

  it('takes a meter that stays at 0 for a room below its floor', () => {
    const r = play(
      [
        { ms: CALIBRATE_MAX_MS + 200, level: 0 },
        { ms: 600, level: 0.7 },
        { ms: 3_000, level: 0 },
      ],
      createAutoStop(),
    );
    expect(r.verdict).toBe('stop');
  });

  it('stops when the room comes up after the voice and stays steady', () => {
    const r = play(
      [
        ...room(400, 0.1),
        { ms: 1_500, level: 0.8 },
        ...room(FRAME_TIMING.maxTakeMs, 0.4), // the phone's gain rose: 12 dB over the calibrated room
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeLessThan(1_900 + FRAME_TIMING.silenceAfterSpeechMs + 3 * STEP);
  });

  it('stops after the voice over a room the fade-in hid from calibration and that moves', () => {
    // The recording fades in: calibration reads 0.05, the room is 0.32 ± 0.08 (more than 4 dB of movement).
    const movingRoom = (ms: number) =>
      Array.from({ length: Math.ceil(ms / STEP) }, (_, i) => ({ ms: STEP, level: 0.32 + (i % 3 - 1) * 0.08 }));
    const r = play(
      [
        { ms: 180, level: 0 },
        { ms: 270, level: 0.05 },
        ...movingRoom(810),
        { ms: 1_530, level: 0.85 },
        ...movingRoom(FRAME_TIMING.maxTakeMs),
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeLessThan(2_790 + FRAME_TIMING.silenceAfterSpeechMs + 3 * STEP);
  });

  it('does not take speech that moves for a steady room', () => {
    const speech = Array.from({ length: 40 }, (_, i) => ({ ms: STEP, level: i % 2 === 0 ? 0.45 : 0.7 }));
    const r = play([...room(400, 0.1), { ms: 300, level: 0.8 }, ...speech], createAutoStop(FRAME_TIMING));
    expect(r.verdict).toBe('go');
  });
});
