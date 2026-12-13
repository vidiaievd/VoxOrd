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
 * The meter's first readings are 0 — the screen's rest value until the native meter speaks, and
 * Android's first `getMaxAmplitude` — so calibration counts only readings above 0 and waits for
 * `CALIBRATE_READINGS` of them (at most `CALIBRATE_MAX_MS`). Taken as noise, those zeros made the
 * bound an absolute −42 dBFS: a room above it was «voice» to the end (platform plan 91, 1.8-124:
 * two quiet takes ran the 15 s ceiling, the voice in the first 2 s). After voice, a level that
 * stays within `STEADY_SPREAD` for the whole wait and `SPEECH_ABOVE_NOISE` under the loudest voice
 * is quiet too — the room after the phone's gain rose, not speech.
 *
 * The recording also fades in over its first second, so the readings calibration gets can sit
 * 8–14 dB under the room: a room louder than 4 dB of movement then stayed «voice» after the voice
 * (1.8-124, phone check 07.12: a 10.3 s take, the word in its first 3 s). So once voice has been
 * heard, a level `VOICE_BELOW_PEAK` under the loudest voice is not voice either, whatever the
 * calibration said — the room after the word is far under the word.
 *
 * The pause inside a word (the closure of *kk*, ~150 ms) is far below 0.8 s. A take of the
 * pronunciation session is a carrier frame («Nå sier jeg … igjen.»), with pauses between its words:
 * it waits longer (`FRAME_TIMING`, platform plan 91, П-24). Thresholds live here only; the web keeps
 * its own copy (`ssz-platform-web/.../pronunciation-trainer/auto-stop.ts`).
 * ────────────────────────────────────────────────────────────────────── */

/** How often the screen reads the level — the native meter's own pace. */
export const AUTO_STOP_POLL_MS = 90;
export const CALIBRATE_MS = 300;
/** Readings above 0 the noise is taken from… */
export const CALIBRATE_READINGS = 2;
/** …unless the meter stays at 0 this long: then the room is quieter than the meter's floor. */
export const CALIBRATE_MAX_MS = 1000;
/** 0.2 of the level scale = 8 dB over the noise. */
export const SPEECH_ABOVE_NOISE = 0.2;
/** Voice heard this long in a row is speech, not a knock. */
export const MIN_SPEECH_MS = 150;
export const SILENCE_AFTER_SPEECH_MS = 800;
export const NO_SPEECH_MS = 7000;
export const MAX_TAKE_MS = 10000;
/** Noise is never taken as louder than this: a learner who speaks at once is still heard. */
const NOISE_CAP = 0.5;
/** 0.1 of the level scale = 4 dB: a level that moves less for the whole wait is not speech. */
export const STEADY_SPREAD = 0.1;
/** 0.3 of the level scale = 12 dB: after voice, a level this far under the loudest voice is the room. */
export const VOICE_BELOW_PEAK = 0.3;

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
  /** The loudest voice of the take. */
  let peak = 0;
  /** Readings of the last `silenceAfterSpeechMs`, once voice has been heard. */
  const recent: Array<{ atMs: number; level: number }> = [];

  /** The whole wait after voice was one steady level well under the voice: the room, louder now. */
  const steadyRoom = (atMs: number): boolean => {
    while ((recent[0]?.atMs ?? atMs) < atMs - silenceAfterSpeechMs) recent.shift();
    const first = recent[0];
    if (first === undefined || atMs - first.atMs < silenceAfterSpeechMs - AUTO_STOP_POLL_MS) return false;
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of recent) {
      lo = Math.min(lo, r.level);
      hi = Math.max(hi, r.level);
    }
    return hi - lo <= STEADY_SPREAD && hi <= peak - SPEECH_ABOVE_NOISE;
  };

  return {
    heard: () => spoke,
    feed(level, atMs) {
      if (atMs >= maxTakeMs) return spoke ? 'stop' : 'silent';
      if (noise === null) {
        if (level > 0) calibration.push(level);
        const enough = atMs >= CALIBRATE_MS && calibration.length >= CALIBRATE_READINGS;
        if (!enough && atMs < CALIBRATE_MAX_MS) return 'go';
        // The quietest reading of the first moments: the learner may already be speaking.
        noise = Math.min(NOISE_CAP, calibration.length > 0 ? Math.min(...calibration) : 0);
      }
      const voice =
        level >= noise + SPEECH_ABOVE_NOISE && (!spoke || level >= peak - VOICE_BELOW_PEAK);
      if (voice) {
        runFrom ??= atMs;
        lastVoiceAt = atMs;
        if (atMs - runFrom >= MIN_SPEECH_MS) spoke = true;
      } else {
        runFrom = null;
      }
      if (spoke) {
        if (voice) peak = Math.max(peak, level);
        recent.push({ atMs, level });
        if (atMs - lastVoiceAt >= silenceAfterSpeechMs || steadyRoom(atMs)) return 'stop';
      }
      if (!spoke && atMs >= noSpeechMs) return 'silent';
      return 'go';
    },
  };
}
