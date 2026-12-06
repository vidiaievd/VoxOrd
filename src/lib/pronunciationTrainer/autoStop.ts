/* ─────────────────────────────────────────────────────────────────────────
 * «Say it» stops by itself (platform plan 95, step 13a). Pure.
 *
 * The learner pressed «stop» late and long tries lost the word (29.11: 4.1 s, voice on 2.4 s).
 * The recorder's level (0..1 over −50…−10 dBFS, every ~90 ms) is fed in with the time since the
 * take began: the first `CALIBRATE_MS` give the room's noise, a level `SPEECH_ABOVE_NOISE` over
 * it is voice — never an absolute bound, a quiet room and a noisy bus differ by more than speech.
 *
 *   - voice for `MIN_SPEECH_MS`, then quiet for `SILENCE_AFTER_SPEECH_MS` → `stop` (the take is sent);
 *   - no voice within `NO_SPEECH_MS` → `silent` (the take is thrown away, nothing is sent);
 *   - `MAX_TAKE_MS` whatever is heard → `stop` (a room that never goes quiet).
 *
 * The pause inside a word (the closure of *kk*, ~150 ms) is far below 0.8 s. A take of the
 * pronunciation session is a carrier frame («Nå sier jeg … igjen.»), with pauses between its words:
 * it waits longer (`FRAME_TIMING`, platform plan 91, П-24). Thresholds live here only; the web keeps
 * its own copy (`ssz-platform-web/.../pronunciation-trainer/auto-stop.ts`).
 * ────────────────────────────────────────────────────────────────────── */

/** How often the screen reads the level — the native meter's own pace. */
export const AUTO_STOP_POLL_MS = 90;
export const CALIBRATE_MS = 300;
/** 0.2 of the level scale = 8 dB over the noise. */
export const SPEECH_ABOVE_NOISE = 0.2;
/** Voice heard this long in a row is speech, not a knock. */
export const MIN_SPEECH_MS = 150;
export const SILENCE_AFTER_SPEECH_MS = 800;
export const NO_SPEECH_MS = 7000;
export const MAX_TAKE_MS = 10000;
/** Noise is never taken as louder than this: a learner who speaks at once is still heard. */
const NOISE_CAP = 0.5;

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
 * A sentence of the pronunciation session: the learner may pause before the word practised, and
 * the frame takes 2–3 s — so a longer pause and a longer ceiling.
 */
export const FRAME_TIMING: AutoStopTiming = {
  silenceAfterSpeechMs: 1600,
  noSpeechMs: 7000,
  maxTakeMs: 15000,
};

export interface AutoStop {
  /** One reading of the level, `atMs` since the take began. */
  feed(level: number, atMs: number): AutoStopVerdict;
  /** Voice has been heard in this take — «listening» instead of «speak». */
  heard(): boolean;
}

export function createAutoStop(timing: AutoStopTiming = WORD_TIMING): AutoStop {
  const { silenceAfterSpeechMs, noSpeechMs, maxTakeMs } = timing;
  let noise: number | null = null;
  const calibration: number[] = [];
  /** When the current run of voice began; null — not in voice now. */
  let runFrom: number | null = null;
  let spoke = false;
  let lastVoiceAt = 0;

  return {
    heard: () => spoke,
    feed(level, atMs) {
      if (atMs >= maxTakeMs) return spoke ? 'stop' : 'silent';
      if (noise === null) {
        if (atMs < CALIBRATE_MS) {
          calibration.push(level);
          return 'go';
        }
        // The quietest reading of the first moments: the learner may already be speaking.
        noise = Math.min(NOISE_CAP, calibration.length > 0 ? Math.min(...calibration) : level);
      }
      const voice = level >= noise + SPEECH_ABOVE_NOISE;
      if (voice) {
        runFrom ??= atMs;
        lastVoiceAt = atMs;
        if (atMs - runFrom >= MIN_SPEECH_MS) spoke = true;
      } else {
        runFrom = null;
      }
      if (spoke && atMs - lastVoiceAt >= silenceAfterSpeechMs) return 'stop';
      if (!spoke && atMs >= noSpeechMs) return 'silent';
      return 'go';
    },
  };
}
