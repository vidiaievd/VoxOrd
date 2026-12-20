import { useEffect, useRef, useState } from 'react';
import { getSrsStats, type SrsStats } from '../api/srs';
import {
  shouldUseReplica,
  vocabularyReplica,
} from '../services/vocabularyReplica';
import { useAuth } from './useAuth';
import { useSwrResource } from './useSwrResource';

/** A count older than this is fetched again when the learner comes back to a tab. */
export const DUE_COUNT_MAX_AGE_MS = 60_000;

export interface DueCount {
  /** Cards due now; `null` when it cannot be known — no badge, no number. */
  count: number | null;
  /** Counted from the phone's copy because the server was out of reach. */
  fromReplica: boolean;
  status: 'loading' | 'loaded' | 'unavailable';
  /** Reviews done today, when the server has said; `null` otherwise (never from the copy). */
  reviewedToday: number | null;
  /**
   * Words and exercise cards among `count`: from the phone's copy with `fromReplica` (platform
   * plan 91, 1.8-75), online from the server's `dueNowWordCount` (1.8-179) — absent from an older
   * server, and then the Review block reads the queue itself.
   */
  split?: { words: number; exercises: number } | null;
  /** Fetch the count again — Today's pull-to-refresh. */
  refresh: () => Promise<void>;
}

/**
 * How many cards are due for review now — the one number the Practice badge, Today and the
 * Practice hero all show (decision D3), so they never disagree.
 *
 * Online it is the server's `dueNowCount`, under the `srs-stats` key Today already reads.
 * With the server out of reach it is counted from the phone's copy of every card the learner
 * is shown — words, exercises and gaps, the same as `dueNowCount` (platform plan 91, 1.8-75) —
 * which also knows the reviews done offline; without a copy it is unknown.
 *
 * `focusKey` is whatever changes when the learner arrives somewhere new (the navigator
 * passes the screen); on a change the count is fetched again if it is over a minute old.
 */
export function useDueCount(focusKey?: string): DueCount {
  const { status: auth } = useAuth();
  const signedIn = auth === 'signedIn';
  const srs = useSwrResource<SrsStats>(
    signedIn ? 'srs-stats' : null,
    getSrsStats,
  );
  const offline = srs.error !== null && shouldUseReplica(srs.error);

  // undefined while the copy is being read; null when there is no copy.
  const [fromCopy, setFromCopy] = useState<
    { total: number; words: number; exercises: number } | null | undefined
  >(undefined);
  useEffect(() => {
    if (!offline) {
      setFromCopy(undefined);
      return;
    }
    let live = true;
    vocabularyReplica
      .dueSplit()
      .then(split => live && setFromCopy(split))
      .catch(() => live && setFromCopy(null));
    return () => {
      live = false;
    };
    // focusKey: a review done offline changes the copy's count; read it again on arrival.
  }, [offline, focusKey]);

  const fetchedAt = useRef(0);
  useEffect(() => {
    if (srs.data === null || srs.stale || offline) return;
    fetchedAt.current = Date.now();
    // The server answered afresh: bring the phone's copy up to it too, so what was reviewed
    // and done online is not due again the moment the network drops (platform plan 91, 1.8-77).
    vocabularyReplica
      .refreshIfOlderThan(DUE_COUNT_MAX_AGE_MS)
      .catch(e => console.warn('[DueCount] Copy not refreshed:', e));
    // `offline` follows `srs.error`, which changes together with `srs.data`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srs.data, srs.stale]);

  const { refresh } = srs;
  const firstFocus = useRef(true);
  useEffect(() => {
    // The first focus is the mount, which fetches anyway.
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    if (!signedIn) return;
    if (Date.now() - fetchedAt.current > DUE_COUNT_MAX_AGE_MS) void refresh();
  }, [focusKey, signedIn, refresh]);

  if (offline) {
    if (fromCopy === undefined)
      return { count: null, fromReplica: false, status: 'loading', refresh: srs.refresh, reviewedToday: null };
    if (fromCopy === null)
      return { count: null, fromReplica: false, status: 'unavailable', refresh: srs.refresh, reviewedToday: null };
    return {
      count: fromCopy.total,
      fromReplica: true,
      status: 'loaded',
      refresh: srs.refresh,
      reviewedToday: null,
      split: { words: fromCopy.words, exercises: fromCopy.exercises },
    };
  }
  if (srs.data !== null) {
    return {
      count: srs.data.dueNowCount,
      fromReplica: false,
      status: 'loaded',
      reviewedToday: srs.data.reviewedTodayCount,
      refresh: srs.refresh,
      split: splitOf(srs.data),
    };
  }
  return {
    count: null,
    fromReplica: false,
    status: srs.status === 'error' || !signedIn ? 'unavailable' : 'loading',
    reviewedToday: null,
    refresh: srs.refresh,
  };
}

/** The server's own words / exercises split of its due count; null from a server without it. */
export function splitOf(stats: SrsStats): { words: number; exercises: number } | null {
  if (typeof stats.dueNowWordCount !== 'number') return null;
  const words = Math.min(stats.dueNowWordCount, stats.dueNowCount);
  return { words, exercises: stats.dueNowCount - words };
}
