import { useEffect, useState } from 'react';

import type { TrainerReference } from '../../api/pronunciationTrainer';
import { getSessionWordReference } from '../../api/soundSession';

/** The word alone with its waveform and sounds — what the verdict draws (platform plan 91, П-24). */
export type WordReference = Extract<TrainerReference, { status: 'ok' }>;

/*
 * The «Слово» button of a pronunciation session (platform plan 91, П-23, OQ-143 (б)): beside the
 * word in its carrier frame, the word alone — the reading trainer's reference (plan 95). A word
 * with no reference (`none`) gets no button; a failed read gets none either and is asked again at
 * the next step.
 */

/** One read per (session, word) while the app runs: a signed link lives longer than a session. */
const cache = new Map<string, Promise<WordReference | null>>();

function referenceOf(attemptId: string, word: string): Promise<WordReference | null> {
  const key = `${attemptId}|${word}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = getSessionWordReference(attemptId, word).then(
      ref => (ref.status === 'ok' ? ref : null),
      () => {
        cache.delete(key);
        return null;
      },
    );
    cache.set(key, pending);
  }
  return pending;
}

const clipOf = (attemptId: string, word: string): Promise<string | null> =>
  referenceOf(attemptId, word).then(ref => ref?.clipUrl ?? null);

/** Test seam: forget what was read. */
export function resetWordClips(): void {
  cache.clear();
}

const NONE: Record<string, string> = {};

/**
 * Word → link of the word alone, for the words of the step that have one. Until the step's words
 * are read, none: a button of the step before never shows on this one.
 */
export function useWordClips(attemptId: string | null, words: readonly string[]): Record<string, string> {
  const [read, setRead] = useState<{ key: string; clips: Record<string, string> } | null>(null);
  const asked = attemptId === null || words.length === 0 ? null : `${attemptId}\u0001${words.join('\u0000')}`;

  useEffect(() => {
    if (attemptId === null || asked === null) return;
    let alive = true;
    const list = asked.split('\u0001')[1]!.split('\u0000');
    Promise.all(list.map(w => clipOf(attemptId, w)))
      .then(urls => {
        if (!alive) return;
        const clips: Record<string, string> = {};
        list.forEach((w, i) => {
          const url = urls[i];
          if (url) clips[w] = url;
        });
        setRead({ key: asked, clips });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [attemptId, asked]);

  return read !== null && read.key === asked ? read.clips : NONE;
}

/**
 * The word alone of one word, read through the same cache as the «Слово» button: after a verdict
 * it is usually there already. Null while unknown, on `none` and on a failure.
 */
export function useWordReference(attemptId: string | null, word: string | null): WordReference | null {
  const [read, setRead] = useState<{ key: string; ref: WordReference | null } | null>(null);
  const key = attemptId === null || word === null ? null : `${attemptId}|${word}`;

  useEffect(() => {
    if (attemptId === null || word === null || key === null) return;
    let alive = true;
    referenceOf(attemptId, word)
      .then(ref => {
        if (alive) setRead({ key, ref });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [attemptId, word, key]);

  return read !== null && read.key === key ? read.ref : null;
}
