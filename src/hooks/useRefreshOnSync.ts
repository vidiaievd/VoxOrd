import { useEffect, useRef } from 'react';
import { EXERCISE_ATTEMPTS_QUEUE, sessionSync } from '../services/sessionSync';
import { exerciseOutboxStore } from '../store/exerciseOutboxStore';

/**
 * Runs `refresh` when the screen's copy went out of date while it stayed open (platform plan 91,
 * 1.8-85): once the sync has sent the queue of work done on the phone, if that queue delivered
 * something (the server now counts it) or the screen still shows a saved copy (the «no
 * connection» banner goes with the fresh read). Screens otherwise read only on arrival, so a
 * learner who handed work in offline saw the old statuses until they left and came back.
 *
 * One read at a time (1.8-89): a network coming back raises several events, each drain reports
 * the queue again, and the screen is still `stale` until its read lands — every report started
 * the whole read anew (the course home three times in two seconds). A report during a read
 * starts one more after it only if the queue delivered something since; a stale copy alone is
 * what the running read already fixes.
 */
export function useRefreshOnSync(refresh: () => Promise<void> | void, stale: boolean) {
  const latest = useRef({ refresh, stale });
  latest.current = { refresh, stale };

  useEffect(() => {
    let alive = true;
    let pending = exerciseOutboxStore.pendingCount;
    let delivered = false;
    let running = false;
    let again = false;

    const run = async () => {
      running = true;
      try {
        do {
          again = false;
          delivered = false;
          try {
            await latest.current.refresh();
          } catch {
            // The screen shows its own read error; the next report tries again.
          }
        } while (again && alive);
      } finally {
        running = false;
      }
    };

    const offQueue = exerciseOutboxStore.subscribe(() => {
      const now = exerciseOutboxStore.pendingCount;
      if (now < pending) delivered = true;
      pending = now;
    });
    const offSync = sessionSync.onQueueFlushed(queue => {
      if (queue !== EXERCISE_ATTEMPTS_QUEUE) return;
      if (running) {
        if (delivered) again = true;
        return;
      }
      if (!delivered && !latest.current.stale) return;
      void run();
    });
    return () => {
      alive = false;
      offQueue();
      offSync();
    };
  }, []);
}
