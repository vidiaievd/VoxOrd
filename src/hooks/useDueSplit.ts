import { useEffect, useState } from 'react';
import { getDueCards } from '../api/srs';
import type { DueCount } from './useDueCount';

/** The breakdown reads the queue itself; the server caps a page here, so past it there is none. */
export const DUE_SPLIT_MAX = 100;

export interface DueSplit {
  words: number;
  /** Exercise and gap cards — what «Exercises to review» opens. */
  exercises: number;
}

/**
 * Words and exercise cards among the due count, or null while unknown or when too many to read.
 *
 * The count says it itself (`due.split`): the phone's copy offline, the server online (1.8-179);
 * from an older server without it, the due queue is read.
 * Today and Practice both show it beside the same big number, so they never disagree
 * (platform plan 91, 1.8-77: Practice put «exercises with mistakes» next to a count of due
 * exercise cards).
 */
export function useDueSplit(due: DueCount): DueSplit | null {
  const [split, setSplit] = useState<DueSplit | null>(null);
  // Said with the count — by the phone's copy offline, by the server online (1.8-179).
  const copySplit = due.split ?? null;
  const count = due.count;
  const worth =
    count !== null && count > 0 && count <= DUE_SPLIT_MAX && !due.fromReplica && !copySplit;
  useEffect(() => {
    if (!worth) {
      setSplit(null);
      return;
    }
    let live = true;
    getDueCards({ limit: DUE_SPLIT_MAX })
      .then(env => {
        if (!live) return;
        const words = env.cards.filter(c => c.contentType === 'VOCABULARY_WORD').length;
        setSplit({ words, exercises: env.cards.length - words });
      })
      .catch(() => live && setSplit(null));
    return () => {
      live = false;
    };
  }, [worth, count]);
  return copySplit ?? split;
}
