import { useEffect, useState } from 'react';
import { exerciseOutboxStore } from '../store/exerciseOutboxStore';

const keyOf = (ids: ReadonlySet<string>) => [...ids].sort().join('\n');

/**
 * Exercises handed in on the phone and still waiting for the server, kept current as the queue
 * changes (platform plan 91, 1.8-85). The set changes identity only when its contents do.
 */
export function useHandedInOffline(): ReadonlySet<string> {
  const [ids, setIds] = useState(() => exerciseOutboxStore.handedInExerciseIds());
  useEffect(() => {
    const update = () =>
      setIds(prev => {
        const next = exerciseOutboxStore.handedInExerciseIds();
        return keyOf(next) === keyOf(prev) ? prev : next;
      });
    // The queue is read from storage on first use; it may have loaded since the first render.
    void exerciseOutboxStore.load().then(update);
    return exerciseOutboxStore.subscribe(update);
  }, []);
  return ids;
}
