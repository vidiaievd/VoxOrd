import { useCallback, useRef, useState, type SetStateAction } from 'react';

/**
 * `useState` whose updater runs at once, on the latest value, exactly once.
 *
 * The practice hooks learn what an answer was inside the updater and act on it right after the
 * call (`onAnswer`, `onComplete`). React runs an updater eagerly only while the component has no
 * pending work; after typing (or a TTS event) it defers it to the next render, the flag is still
 * empty when read, and the answer is silently dropped — 1.8-82: no typed spelling answer reached
 * the review's grading. Here the updater is applied to a ref first and the result is handed to
 * React as a plain value, so whatever it sets is known when the call returns. Updaters must be
 * free of effects React would repeat (they no longer are repeated: each runs once).
 */
export function useSyncState<T>(initial: T | (() => T)) {
  const [state, setReactState] = useState(initial);
  const ref = useRef(state);

  const setState = useCallback((action: SetStateAction<T>) => {
    const next =
      typeof action === 'function' ? (action as (prev: T) => T)(ref.current) : action;
    if (Object.is(next, ref.current)) return;
    ref.current = next;
    setReactState(next);
  }, []);

  return [state, setState] as const;
}
