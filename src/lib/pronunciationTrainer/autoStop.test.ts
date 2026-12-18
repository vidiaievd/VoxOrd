import {
  type AutoStopVerdict,
  BACKGROUND_EAR_MIN_MS,
  BACKGROUND_EAR_MS,
  createAutoStop,
  createBackgroundEar,
  FRAME_TIMING,
  MAX_TAKE_MS,
  NO_SPEECH_MS,
  SILENCE_AFTER_SPEECH_MS,
  MIN_SPEECH_MS,
  WARM_MAX_MS,
  WORD_TIMING,
} from './autoStop';
import { dbfsOf } from '../../services/recorder/nativeRecorder';

const STEP = 90;

type Segment = { ms: number; db: number | null } | { ms: number; cycle: number[] };

/** Feeds `segments` of loudness (dBFS) at the screen's pace; the first verdict that is not `go`. */
function play(segments: Segment[], auto = createAutoStop()) {
  let at = 0;
  for (const seg of segments) {
    const end = at + seg.ms;
    for (let i = 0; at < end; at += STEP, i++) {
      const db = 'cycle' in seg ? seg.cycle[i % seg.cycle.length]! : seg.db;
      const verdict: AutoStopVerdict = auto.feed(db, at);
      if (verdict !== 'go') return { verdict, atMs: at };
    }
  }
  return { verdict: 'go' as const, atMs: at };
}

/** What the ear heard between takes: `cycle` over `ms`, ending when the take begins. */
function heardBefore(ms: number, cycle: number[]): number[] {
  const ear = createBackgroundEar();
  let at = 0;
  for (let i = 0; at < ms; at += STEP, i++) ear.hear(cycle[i % cycle.length]!, at);
  return ear.heard(at);
}

/** Music or a TV: never one level, its loud moments at −30 dBFS. */
const TV = [-40, -34, -31, -37, -30, -36, -45, -33];

describe('createAutoStop (plan 95, step 13a; plan 91, phase 9, M2: the web rule over the Android peak meter)', () => {
  it('stops after the word once it has been quiet for a while', () => {
    const r = play([
      { ms: 600, db: -65 },
      { ms: 500, db: -35 },
      { ms: 3_000, db: -65 },
    ]);
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeGreaterThanOrEqual(1_100 + SILENCE_AFTER_SPEECH_MS - STEP);
    expect(r.atMs).toBeLessThan(1_100 + SILENCE_AFTER_SPEECH_MS + 2 * STEP);
  });

  it('does not stop on the pause inside a word', () => {
    const r = play([
      { ms: 400, db: -65 },
      { ms: 300, db: -35 },
      { ms: 200, db: -65 },
      { ms: 200, db: -38 },
      { ms: 400, db: -65 },
    ]);
    expect(r.verdict).toBe('go');
  });

  it('gives up on a take with no voice', () => {
    const r = play([{ ms: NO_SPEECH_MS + 500, db: -60 }]);
    expect(r.verdict).toBe('silent');
    expect(r.atMs).toBeGreaterThanOrEqual(NO_SPEECH_MS);
  });

  it('takes steady noise for noise and a knock for no voice', () => {
    expect(play([{ ms: NO_SPEECH_MS + 500, db: -50 }]).verdict).toBe('silent');
    expect(
      play([
        { ms: 1_000, db: -65 },
        { ms: 90, db: -20 },
        { ms: NO_SPEECH_MS, db: -65 },
      ]).verdict,
    ).toBe('silent');
  });

  it('never calls a take silent when the browser does not analyse, and still ends it', () => {
    expect(play([{ ms: NO_SPEECH_MS + 500, db: null }]).verdict).toBe('go');
    expect(play([{ ms: MAX_TAKE_MS + 200, db: null }]).verdict).toBe('stop');
  });

  it('stops a take that never goes quiet', () => {
    const r = play([
      { ms: 300, db: -65 },
      { ms: MAX_TAKE_MS, db: -30 },
    ]);
    expect(r.verdict).toBe('stop');
  });
});

describe('createAutoStop with the session frame (plan 91, П-24)', () => {
  it('waits out the pause before the word of a carrier frame', () => {
    const r = play(
      [
        { ms: 400, db: -65 },
        { ms: 700, db: -35 },
        { ms: 1_100, db: -65 },
        { ms: 900, db: -35 },
        { ms: 1_000, db: -65 },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('go');
  });

  it('stops once the frame is over and the room is quiet', () => {
    const r = play(
      [
        { ms: 400, db: -65 },
        { ms: 2_000, db: -35 },
        { ms: 3_000, db: -65 },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeGreaterThanOrEqual(2_400 + FRAME_TIMING.silenceAfterSpeechMs - STEP);
  });

  it('says when voice has been heard', () => {
    const auto = createAutoStop(FRAME_TIMING);
    play([{ ms: 600, db: -65 }], auto);
    expect(auto.heard()).toBe(false);
    auto.feed(-34, 700);
    auto.feed(-34, 790);
    auto.feed(-34, 880);
    // The phone's peak meter needs a quarter of a second of voice, not 150 ms.
    expect(auto.heard()).toBe(false);
    auto.feed(-34, 970);
    expect(auto.heard()).toBe(true);
  });
});

describe('createAutoStop over a room (plan 91, 1.8-124)', () => {
  it('takes a meter at its floor for a room under it', () => {
    const r = play([
      { ms: WARM_MAX_MS + 200, db: null },
      { ms: 600, db: -40 },
      { ms: 3_000, db: -110 },
    ]);
    expect(r.verdict).toBe('stop');
  });

  it('stops when the room comes up after the voice (the gain rose)', () => {
    const r = play(
      [
        { ms: 400, db: -65 },
        { ms: 1_500, db: -25 },
        { ms: FRAME_TIMING.maxTakeMs, cycle: [-46, -44, -45] },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeLessThan(1_900 + FRAME_TIMING.silenceAfterSpeechMs + 3 * STEP);
  });

  it('follows a recording that fades in over its first second', () => {
    // The phone's recording rises 14 dB to the room (−45) — none of it is voice.
    const fade = Array.from({ length: 11 }, (_, i) => -59 + i * 1.3);
    const r = play(
      [
        { ms: 180, db: null },
        ...fade.map((db) => ({ ms: STEP, db })),
        { ms: NO_SPEECH_MS, db: -45 },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('silent');
  });

  it('does not take speech that moves for a room', () => {
    const r = play(
      [
        { ms: 400, db: -65 },
        { ms: 300, db: -30 },
        { ms: 3_600, cycle: [-45, -33] },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('go');
  });
});

describe('createAutoStop against music or a TV (plan 91, pronunciation phase 8)', () => {
  it('does not take music that was there from the start for voice', () => {
    const r = play([{ ms: NO_SPEECH_MS + 500, cycle: TV }], createAutoStop(FRAME_TIMING));
    expect(r.verdict).toBe('silent');
  });

  it('hears the learner over the music and stops after them, though the music goes on', () => {
    const r = play(
      [
        { ms: 1_500, cycle: TV },
        { ms: 1_500, cycle: [-19, -22, -17, -24, -18] },
        { ms: FRAME_TIMING.maxTakeMs, cycle: TV },
      ],
      createAutoStop(FRAME_TIMING),
    );
    expect(r.verdict).toBe('stop');
    expect(r.atMs).toBeGreaterThanOrEqual(3_000 + FRAME_TIMING.silenceAfterSpeechMs - STEP);
    expect(r.atMs).toBeLessThan(3_000 + FRAME_TIMING.silenceAfterSpeechMs + 3 * STEP);
  });

  it('remembers the TV it heard between takes when the take begins in its pause', () => {
    const take: Segment[] = [
      { ms: 900, db: -60 }, // the presenter pauses
      { ms: NO_SPEECH_MS, cycle: TV },
    ];
    expect(play(take, createAutoStop(FRAME_TIMING, heardBefore(6_000, TV))).verdict).toBe('silent');
    // Without the ear the pause is the background and the TV is «voice».
    expect(play(take, createAutoStop(FRAME_TIMING)).verdict).toBe('go');
  });

  it('still hears a learner who said the word to themselves before «record»', () => {
    const between = heardBefore(6_000, [-60, -60, -60, -60, -60, -60, -60, -21, -19, -60]);
    const r = play(
      [
        { ms: 1_000, db: -60 },
        { ms: 800, db: -22 },
        { ms: 2_000, db: -60 },
      ],
      createAutoStop(WORD_TIMING, between),
    );
    expect(r.verdict).toBe('stop');
  });

  it('hears a learner who speaks at once', () => {
    const r = play(
      [
        { ms: 180, db: -60 },
        { ms: 900, db: -22 },
        { ms: 2_000, db: -60 },
      ],
      createAutoStop(),
    );
    expect(r.verdict).toBe('stop');
  });
});

describe('createBackgroundEar', () => {
  it('says nothing until it has heard enough', () => {
    const ear = createBackgroundEar();
    ear.hear(-50, 0);
    ear.hear(-50, BACKGROUND_EAR_MIN_MS - STEP);
    expect(ear.heard(BACKGROUND_EAR_MIN_MS - STEP)).toEqual([]);
    ear.hear(-50, BACKGROUND_EAR_MIN_MS);
    expect(ear.heard(BACKGROUND_EAR_MIN_MS)).toHaveLength(3);
  });

  it('keeps only the last seconds and skips a meter that cannot tell', () => {
    const ear = createBackgroundEar();
    ear.hear(-20, 0);
    ear.hear(null, 1_000);
    for (let at = 2_000; at <= 2_000 + BACKGROUND_EAR_MS; at += 1_000) ear.hear(-50, at);
    expect(ear.heard(2_000 + BACKGROUND_EAR_MS)).toEqual(Array(7).fill(-50));
  });
});

describe('Android\'s peak meter (plan 91, phase 9, M2)', () => {
  it('reads getMaxAmplitude as dBFS, and a zero as no reading', () => {
    expect(dbfsOf(32767)).toBeCloseTo(0, 5);
    expect(dbfsOf(3277)).toBeCloseTo(-20, 1);
    expect(dbfsOf(0)).toBeNull();
    expect(dbfsOf(undefined)).toBeNull();
    expect(dbfsOf(-3)).toBeNull();
  });

  it('wants voice for a quarter of a second: a clink of dishes is not a word', () => {
    expect(MIN_SPEECH_MS).toBe(250);
    const clink = play([
      { ms: 1_000, db: -60 },
      { ms: 180, db: -30 },
      { ms: NO_SPEECH_MS, db: -60 },
    ]);
    expect(clink.verdict).toBe('silent');
    const word = play([
      { ms: 1_000, db: -60 },
      { ms: 360, db: -30 },
      { ms: 2_000, db: -60 },
    ]);
    expect(word.verdict).toBe('stop');
  });

  it('is not held open by a TV heard between takes, though its pause starts the take', () => {
    const ear = heardBefore(5_000, TV);
    const r = play(
      [
        { ms: 700, db: -60 },
        { ms: 2_000, db: -60 },
      ],
      createAutoStop(FRAME_TIMING, ear),
    );
    // The TV's pause is not a «voice»: nothing was said, so the take is still waiting for one.
    expect(r.verdict).toBe('go');
  });
});
