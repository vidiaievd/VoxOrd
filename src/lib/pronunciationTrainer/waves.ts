import type { FeedbackWord } from '../../api/precheck';
import type { TimedSound } from '../../api/pronunciationTrainer';

/* ─────────────────────────────────────────────────────────────────────────
 * Two waves on one grid (platform plan 95, П-8 items 4–5; VoxOrd phase 2, steps 8–9). Pure.
 *
 * The reference is already cut to its sound by media-service (`trimSilence`: 100 ms before the
 * first sound, 150 ms after the last). The learner's try is a whole recording — a breath, a
 * click, silence — so it is cut here to the word as Azure heard it, padded the same way, and
 * both are drawn on one time scale: the longer of the two fills the width. A long `takk`
 * against a short `tak` is then a longer wave, which is the point of the screen.
 * ────────────────────────────────────────────────────────────────────── */

/** media-service's `trimSilence` margins, so a cut try stands beside the reference fairly. */
export const LEAD_MS = 100;
export const TAIL_MS = 150;

/** Below this Azure's score of a sound or word reads as unclear — the engine's `UNCLEAR_BELOW`. */
export const WEAK_BELOW = 60;

/** A stretch of a recording, ms from its start. */
export interface Span {
  fromMs: number;
  toMs: number;
}

/** A sound drawn on a wave: where it starts on the wave's own clock, and whether it was weak. */
export interface SoundMark {
  symbol: string;
  atMs: number;
  durationMs: number;
  weak: boolean;
}

/** What the try of one word gave: its stretch of the recording, its score and its sounds. */
export interface HeardWord {
  span: Span;
  accuracy: number | null;
  marks: SoundMark[];
}

const fold = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The word said in a try, as Azure heard and timed it: the first heard word equal to the one
 * practised, else — a try of one word — the only timed word there is. Null when nothing was
 * timed: the wave is then drawn whole, without marks.
 */
export function heardWord(
  words: readonly FeedbackWord[],
  practised: string,
  recordingMs: number,
): HeardWord | null {
  const timed = words.filter(w => w.startMs !== undefined && w.endMs !== undefined);
  const wanted = fold(practised);
  const word = timed.find(w => fold(w.text) === wanted) ?? (timed.length === 1 ? timed[0] : undefined);
  if (word === undefined || word.startMs === undefined || word.endMs === undefined) return null;
  const fromMs = Math.max(0, word.startMs - LEAD_MS);
  const toMs = recordingMs > 0 ? Math.min(recordingMs, word.endMs + TAIL_MS) : word.endMs + TAIL_MS;
  const marks: SoundMark[] = [];
  for (const p of word.phonemes ?? []) {
    if (p.startMs === null || p.durationMs === null) continue;
    marks.push({
      symbol: p.symbol,
      atMs: p.startMs - fromMs,
      durationMs: p.durationMs,
      weak: p.accuracy !== null && p.accuracy < WEAK_BELOW,
    });
  }
  return { span: { fromMs, toMs: Math.max(fromMs + 1, toMs) }, accuracy: word.accuracy, marks };
}

/** The reference's sounds as marks; a reference is never weak. */
export function referenceMarks(sounds: readonly TimedSound[] | null): SoundMark[] {
  return (sounds ?? []).map(s => ({ symbol: s.symbol, atMs: s.startMs, durationMs: s.durationMs, weak: false }));
}

/**
 * The part of a waveform over `span`. `peaks` are evenly spread over `totalMs` (media-service's
 * 100 points over the whole recording); the slice keeps the points whose centre falls inside,
 * and at least one, so a very short word still draws.
 */
export function slicePeaks(peaks: readonly number[], totalMs: number, span: Span): number[] {
  if (peaks.length === 0 || totalMs <= 0) return [];
  const step = totalMs / peaks.length;
  const out: number[] = [];
  peaks.forEach((p, i) => {
    const centre = (i + 0.5) * step;
    if (centre >= span.fromMs && centre <= span.toMs) out.push(p);
  });
  if (out.length > 0) return out;
  const i = Math.min(peaks.length - 1, Math.max(0, Math.floor(span.fromMs / step)));
  return [peaks[i] ?? 0];
}

/** The shared time scale: the longer wave fills the width; never zero. */
export function sharedScaleMs(...lengths: Array<number | null | undefined>): number {
  return Math.max(1, ...lengths.map(l => (typeof l === 'number' && l > 0 ? l : 0)));
}

/** Loudest point = 1, so a quiet try is as readable as Finn. All zero stays zero. */
export function normalise(peaks: readonly number[]): number[] {
  const top = Math.max(0, ...peaks);
  return top > 0 ? peaks.map(p => Math.max(0, p) / top) : peaks.map(() => 0);
}

/**
 * Where the cursor is between two polls of the player (step 9): the last position the player
 * reported, moved on by the time since at the playback speed, never past the end. The bridge
 * answers `getCurrentTime` asynchronously and a few times a second; drawing only what it says
 * would make the cursor jump.
 */
export function cursorAt(
  polledMs: number,
  polledAt: number,
  now: number,
  speed: number,
  lengthMs: number,
): number {
  const moved = polledMs + Math.max(0, now - polledAt) * speed;
  return Math.min(lengthMs, Math.max(0, moved));
}

/* ── A sound in both waves (platform plan 91, П-24) ───────────────────── */

/** A sound alone is too short to hear: its stretch is widened this much on each side. */
export const SOUND_PAD_MS = 60;

/**
 * The same sound on the other wave. When both name the same sounds in the same order — by place;
 * else the same symbol by its count (the second «e» against the second «e»). Null when the other
 * wave has no such sound: a learner who swallowed it, or a reference without its sounds.
 */
export function matchingMark(
  from: readonly SoundMark[],
  mark: SoundMark,
  other: readonly SoundMark[],
): SoundMark | null {
  const index = from.indexOf(mark);
  if (index < 0) return null;
  const sameOrder = from.length === other.length && from.every((m, i) => m.symbol === other[i]?.symbol);
  if (sameOrder) return other[index] ?? null;
  const nth = from.slice(0, index).filter(m => m.symbol === mark.symbol).length;
  return other.filter(m => m.symbol === mark.symbol)[nth] ?? null;
}

/**
 * Where a sound is in its file: `offsetMs` is where the drawn wave begins in the file (the try's
 * cut, 0 for the reference), padded and kept inside `[offsetMs, offsetMs + lengthMs]`.
 */
export function soundSpan(mark: SoundMark, offsetMs: number, lengthMs: number): Span {
  const fromMs = Math.max(offsetMs, offsetMs + mark.atMs - SOUND_PAD_MS);
  const toMs = Math.min(offsetMs + lengthMs, offsetMs + mark.atMs + mark.durationMs + SOUND_PAD_MS);
  return { fromMs, toMs: Math.max(fromMs + 1, toMs) };
}
