import type { FeedbackWord } from '../api/precheck';
import { tokenize } from '../kernel/text';
import { WEAK_BELOW } from './pronunciationTrainer/waves';

/* ─────────────────────────────────────────────────────────────────────────
 * What a take of a dictionary word came to, for its card (platform plan 106, К4). Pure.
 *
 * The server names only the words it heard: one left out is simply not there, and one said besides
 * («en» of «en stilling») is there with nothing to match. So the entry's own words are walked, each
 * finds what was heard of it, and one that was not said counts as 0 — else «passe» said for «passe
 * på» would score like the whole expression. A score is how close the word was said, out of 100; it
 * is not a percentage, and it moves nothing.
 * ────────────────────────────────────────────────────────────────────── */

export interface ScoredWord {
  /** As the entry writes it. */
  text: string;
  /** 0–100; 0 when it was not heard. */
  score: number;
  weak: boolean;
}

export interface WordScore {
  /** The word's score; of an expression, the mean of its words (Р10). */
  score: number;
  words: ScoredWord[];
  /** IPA of the weakest unclear sound of the weakest word; null when there is none to name. */
  weakSound: string | null;
  /** Something in it is unclear — worth training (`WEAK_BELOW`). */
  weak: boolean;
}

const fold = (s: string) => s.normalize('NFC').toLowerCase();

/** Null when nothing of the entry was measured: the take says nothing about how it is said. */
export function scoreOf(text: string, heard: readonly FeedbackWord[]): WordScore | null {
  const left = heard.filter(w => w.accuracy !== null);
  const pairs = tokenize(text).map(({ w }) => {
    const at = left.findIndex(h => fold(h.text) === fold(w));
    return { text: w, heard: at === -1 ? null : left.splice(at, 1)[0]! };
  });
  if (!pairs.some(p => p.heard !== null)) return null;

  const words = pairs.map(p => {
    const score = p.heard?.accuracy ?? 0;
    return { text: p.text, score, weak: score < WEAK_BELOW };
  });
  // The weakest word that was said at all: only it has sounds to name.
  const weakest = pairs.reduce<FeedbackWord | null>(
    (low, { heard: h }) => (h !== null && (low === null || h.accuracy! < low.accuracy!) ? h : low),
    null,
  );
  const sound = (weakest?.phonemes ?? [])
    .filter(p => p.symbol !== '' && p.accuracy !== null && p.accuracy < WEAK_BELOW)
    .sort((a, b) => a.accuracy! - b.accuracy!)[0];
  return {
    score: Math.round(words.reduce((sum, w) => sum + w.score, 0) / words.length),
    words,
    weakSound: sound?.symbol ?? null,
    weak: words.some(w => w.weak),
  };
}
