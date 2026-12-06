import { useEffect, useState } from 'react';

import { getSessionWordReference } from '../../api/soundSession';

/*
 * The «Слово» button of a pronunciation session (platform plan 91, П-23, OQ-143 (б)): beside the
 * word in its carrier frame, the word alone — the reading trainer's reference (plan 95). A word
 * with no reference (`none`) gets no button; a failed read gets none either and is asked again at
 * the next step.
 */

/** One read per (session, word) while the app runs: a signed link lives longer than a session. */
const cache = new Map<string, Promise<string | null>>();

function clipOf(attemptId: string, word: string): Promise<string | null> {
  const key = `${attemptId}|${word}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = getSessionWordReference(attemptId, word).then(
      ref => (ref.status === 'ok' ? ref.clipUrl : null),
      () => {
        cache.delete(key);
        return null;
      },
    );
    cache.set(key, pending);
  }
  return pending;
}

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
