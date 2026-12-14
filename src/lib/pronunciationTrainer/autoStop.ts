/* ─────────────────────────────────────────────────────────────────────────
 * «Say it» stops by itself (platform plan 95, step 13a; voice against a background — plan 91,
 * pronunciation phase 8, 1.8-124). Pure.
 *
 * The learner pressed «stop» late and long tries lost the word (29.11: 4.1 s, voice on 2.4 s), so
 * the recorder's loudness — dBFS, the RMS of the last ~43 ms (`RecorderPort.loudness`) — is fed in
 * with the time since the take began:
 *
 *   - voice for `MIN_SPEECH_MS`, then no voice for `silenceAfterSpeechMs` → `stop` (sent);
 *   - no voice within `noSpeechMs` → `silent` (thrown away, nothing sent, no attempt spent);
 *   - `maxTakeMs` whatever is heard → `stop`.
 *
 * Voice is a reading `SPEECH_ABOVE_BACKGROUND_DB` over the take's background. The background is
 * there before the learner speaks and stays after, and music or a TV is never one level: it is
 * described by its loud moments, not its quietest (the quietest made every beat of a song and
 * every sentence of a TV «voice» — a take of music alone was sent, a take with the TV on ran to
 * its ceiling). So the background starts as the loudest reading of the warm-up (`WARM_MS`), or
 * higher — the `BACKGROUND_QUANTILE` of what the microphone heard between takes (`background`,
 * see `createBackgroundEar`) + `BACKGROUND_LIFT_DB`: a TV that paused during the warm-up still
 * talked before «record».
 * Every later reading that is not voice raises it; it is held `BACKGROUND_HOLD_MS` and then let
 * down by `BACKGROUND_FALL_DB_PER_S`. Readings within `VOICE_TAIL_MS` of voice are the voice's own
 * tail and teach it nothing. Once voice has been heard, a reading `VOICE_BELOW_PEAK_DB` under the
 * loudest voice is not voice either (the room after the gain rose).
 *
 * The learner who speaks at once: a warm-up reading `SPEAKING_AT_ONCE_DB` over the warm-up's
 * quietest is the learner, not the background. Whether a sound is voiced (periodic) does not
 * help — music and a TV are voiced too; only loudness against the take's own background does
 * (research: `docs/plan/91-pronunciation-drafts/research/f8/`, 960 takes of synthesised voice
 * over music, songs, TV in four languages, a café, noise and dishes).
 *
 * A meter that gives nothing reports null: a take that never read above `SILENT_DB` is not called
 * silent (the server judges it instead).
 *
 * This is the web's rule (`ssz-platform-web/.../pronunciation-trainer/auto-stop.ts`, plan 91, phase 8)
 * on the phone (phase 9, M2): the same code over Android's peak meter — `getMaxAmplitude` as dBFS,
 * `20·log10(amp/32767)`, the first 0 being «no reading» (`RecorderPort.loudness`). No PCM and no native
 * code: the research (`docs/plan/91-pronunciation-drafts/research/f8/`, «M2») ran the rule on the corpus
 * with the Android meter emulated. Two numbers differ from the web, both from that run: voice must last
 * `MIN_SPEECH_MS` 250 (a peak meter catches a clink of dishes in 150) and the between-takes background
 * is lifted by 0 dB (+2 lost voice). The ear is not optional: without it 78 background takes in 720
 * were sent. Keep the two files in step.
 * ────────────────────────────────────────────────────────────────────── */

/** How often the screen reads the loudness. */
export const AUTO_STOP_POLL_MS = 90;
/** The background's first estimate is taken from this much of the take… */
export const WARM_MS = 300;
/** …and from at least this many readings the meter gave… */
export const WARM_READINGS = 2;
/** …unless it gives none this long: then the room is under the meter's floor. */
export const WARM_MAX_MS = 1000;
/** Readings at or under this are the meter's floor, not a room. */
export const SILENT_DB = -100;
/** A warm-up reading this far over the warm-up's quietest is the learner speaking at once. */
export const SPEAKING_AT_ONCE_DB = 20;
/** Voice is this far over the background. */
export const SPEECH_ABOVE_BACKGROUND_DB = 4;
/** Voice heard this long in a row is speech, not a knock. */
export const MIN_SPEECH_MS = 250;
/** The background stays at its loudest this long before it is let down… */
export const BACKGROUND_HOLD_MS = 1500;
/** …this fast. */
export const BACKGROUND_FALL_DB_PER_S = 1;
/** After voice, readings this close in time are its tail, not the background. */
export const VOICE_TAIL_MS = 300;
/** After voice, a reading this far under the loudest voice is the room. */
export const VOICE_BELOW_PEAK_DB = 12;
/** The share of the readings between takes the background starts from: robust to a learner who
 * said the word to themselves, or a clip played, for less than 40 % of the time… */
export const BACKGROUND_QUANTILE = 0.6;
/** …lifted by this much (the web lifts it by 3: a peak meter already reads the loud syllables). */
export const BACKGROUND_LIFT_DB = 0;
/** Between takes, the ear keeps this much… */
export const BACKGROUND_EAR_MS = 6000;
/** …and is not asked when it heard less than this. */
export const BACKGROUND_EAR_MIN_MS = 1500;

export const SILENCE_AFTER_SPEECH_MS = 800;
export const NO_SPEECH_MS = 7000;
export const MAX_TAKE_MS = 10000;

export type AutoStopVerdict = 'go' | 'stop' | 'silent';

/** The waits a take is judged by; the trainer's word by default. */
export interface AutoStopTiming {
  silenceAfterSpeechMs: number;
  noSpeechMs: number;
  maxTakeMs: number;
}

export const WORD_TIMING: AutoStopTiming = {
  silenceAfterSpeechMs: SILENCE_AFTER_SPEECH_MS,
  noSpeechMs: NO_SPEECH_MS,
  maxTakeMs: MAX_TAKE_MS,
};

/**
 * A take of the pronunciation session is a carrier frame («Nå sier jeg … igjen.», plan 91, П-24):
 * the learner may pause before the word practised and the frame takes 2–3 s — a longer pause and
 * a longer ceiling.
 */
export const FRAME_TIMING: AutoStopTiming = {
  silenceAfterSpeechMs: 1600,
  noSpeechMs: 7000,
  maxTakeMs: 15000,
};

export interface AutoStop {
  /** One reading, dBFS (null: no reading yet), `atMs` since the take began. */
  feed(db: number | null, atMs: number): AutoStopVerdict;
  /** Voice has been heard in this take — «listening» instead of «speak». */
  heard(): boolean;
}

/** The `q` quantile of the readings above the meter's floor; -Infinity when there are none. */
export function quantileDb(readings: readonly number[], q: number): number {
  const sorted = readings.filter(r => r > SILENT_DB).sort((a, b) => a - b);
  if (sorted.length === 0) return -Infinity;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}

/**
 * @param background what the microphone heard between takes (`BackgroundEar.heard`), dBFS; empty —
 * the take learns its background alone.
 */
export function createAutoStop(
  timing: AutoStopTiming = WORD_TIMING,
  background: readonly number[] = [],
): AutoStop {
  const { silenceAfterSpeechMs, noSpeechMs, maxTakeMs } = timing;
  const before = quantileDb(background, BACKGROUND_QUANTILE) + BACKGROUND_LIFT_DB;
  const warm: number[] = [];
  /** The background, dBFS; null until the warm-up is over. */
  let floor: number | null = null;
  let raisedAt = 0;
  let runFrom: number | null = null;
  let spoke = false;
  let lastVoiceAt = -Infinity;
  /** Whether the meter ever read above its floor — a browser without an analyser never does. */
  let metered = false;
  /** The loudest voice of the take. */
  let peak = -Infinity;

  return {
    heard: () => spoke,
    feed(reading, atMs) {
      const db = reading !== null && reading > SILENT_DB ? reading : SILENT_DB;
      if (db > SILENT_DB) metered = true;
      if (atMs >= maxTakeMs) return spoke || !metered ? 'stop' : 'silent';
      if (floor === null) {
        if (db > SILENT_DB) warm.push(db);
        const enough = atMs >= WARM_MS && warm.length >= WARM_READINGS;
        if (!enough && atMs < WARM_MAX_MS) return 'go';
        // The warm-up's loudest — leaving out the learner who already speaks.
        const quietest = Math.min(...warm);
        const room = warm.filter(w => w <= quietest + SPEAKING_AT_ONCE_DB);
        floor = Math.max(room.length > 0 ? Math.max(...room) : SILENT_DB, before);
        raisedAt = atMs;
      }
      const voice =
        db > SILENT_DB &&
        db >= floor + SPEECH_ABOVE_BACKGROUND_DB &&
        (!spoke || db >= peak - VOICE_BELOW_PEAK_DB);
      if (voice) {
        runFrom ??= atMs;
        lastVoiceAt = atMs;
        if (atMs - runFrom >= MIN_SPEECH_MS) spoke = true;
        if (spoke) peak = Math.max(peak, db);
      } else {
        runFrom = null;
        if (atMs - lastVoiceAt > VOICE_TAIL_MS) {
          if (db > floor) {
            floor = db;
            raisedAt = atMs;
          } else if (atMs - raisedAt > BACKGROUND_HOLD_MS) {
            floor = Math.max(db, floor - (BACKGROUND_FALL_DB_PER_S * AUTO_STOP_POLL_MS) / 1000);
          }
        }
      }
      if (spoke && atMs - lastVoiceAt >= silenceAfterSpeechMs) return 'stop';
      if (!spoke && metered && atMs >= noSpeechMs) return 'silent';
      return 'go';
    },
  };
}

/**
 * The microphone between takes: the screen keeps the stream open for its takes, so it hears the
 * room while the learner reads a verdict or listens — the TV's whole sentence, not the warm-up's
 * pause. Fed at the auto-stop's pace while no take records; `heard` gives the last
 * `BACKGROUND_EAR_MS` of it, or nothing when it heard less than `BACKGROUND_EAR_MIN_MS`.
 */
export interface BackgroundEar {
  hear(db: number | null, atMs: number): void;
  heard(atMs: number): number[];
}

export function createBackgroundEar(): BackgroundEar {
  const readings: Array<{ atMs: number; db: number }> = [];
  const prune = (atMs: number) => {
    while (readings.length > 0 && readings[0]!.atMs < atMs - BACKGROUND_EAR_MS) readings.shift();
  };
  return {
    hear(db, atMs) {
      prune(atMs);
      if (db !== null && db > SILENT_DB) readings.push({ atMs, db });
    },
    heard(atMs) {
      prune(atMs);
      const first = readings[0];
      if (first === undefined || atMs - first.atMs < BACKGROUND_EAR_MIN_MS) return [];
      return readings.map(r => r.db);
    },
  };
}
