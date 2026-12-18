/**
 * Whether the app itself is making a sound — plan 91-pronunciation, phase 9, M2.
 *
 * On Android the microphone (`MIC` source) has no echo cancellation, and the phone's speaker sits
 * next to it: a model clip, «Slowly» or the learner's own take played back would be heard as the
 * room by the between-takes «ear» and raise the background the auto-stop judges voice against.
 * The browser cancels the echo; the phone cannot, so the ear is deaf while the app plays and for
 * `TAIL_MS` after (the room's own ring). The players set a source on and off; the ear asks.
 */

/** The echo's tail after the last sound ended. */
export const PLAYBACK_TAIL_MS = 600;

const sounding = new Set<string>();
let endedAt = -Infinity;

/** A player starts (`on`) or stops sounding; `source` names the player. */
export function setPlaying(source: string, on: boolean, at: number = Date.now()): void {
  if (on) {
    sounding.add(source);
  } else if (sounding.delete(source)) {
    endedAt = at;
  }
}

/** True when nothing plays and nothing played in the last `PLAYBACK_TAIL_MS`. */
export function roomIsQuiet(at: number = Date.now()): boolean {
  return sounding.size === 0 && at - endedAt >= PLAYBACK_TAIL_MS;
}

/** Test seam. */
export function resetPlaybackGate(): void {
  sounding.clear();
  endedAt = -Infinity;
}
