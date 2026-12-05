import { useEffect, useRef } from 'react';
import { EXERCISE_ATTEMPTS_QUEUE, sessionSync } from '../services/sessionSync';
import { exerciseOutboxStore } from '../store/exerciseOutboxStore';

/**
 * Runs `refresh` when the screen's copy went out of date while it stayed open (platform plan 91,
 * 1.8-85): once the sync has sent the queue of work done on the phone, if that queue delivered
 * something (the server now counts it) or the screen still shows a saved copy (the «no
 * connection» banner goes with the fresh read). Screens otherwise read only on arrival, so a
 * learner who handed work in offline saw the old statuses until they left and came back.
 */
export function useRefreshOnSync(refresh: () => Promise<void> | void, stale: boolean) {
  const latest = useRef({ refresh, stale });
  latest.current = { refresh, stale };

  useEffect(() => {
    let pending = exerciseOutboxStore.pendingCount;
    let delivered = false;
    const offQueue = exerciseOutboxStore.subscribe(() => {
      const now = exerciseOutboxStore.pendingCount;
      if (now < pending) delivered = true;
      pending = now;
    });
    const offSync = sessionSync.onQueueFlushed(queue => {
      if (queue !== EXERCISE_ATTEMPTS_QUEUE) return;
      if (!delivered && !latest.current.stale) return;
      delivered = false;
      void latest.current.refresh();
    });
    return () => {
      offQueue();
      offSync();
    };
  }, []);
}
