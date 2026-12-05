import { useEffect, useState } from 'react';
import { useUiLanguage } from '../i18n';
import { loadDueExercises, type LoadedDueExercises } from '../services/exerciseReview';
import { exerciseOutboxStore } from '../store/exerciseOutboxStore';
import { mistakeOverlayStore } from '../store/mistakeOverlayStore';
import { useAuth } from './useAuth';

/**
 * «Exercises to review» on the Practice root (platform plan 91, 1.8-75): the exercises of the
 * due queue, offline included. Read again on `nonce` (pull to refresh, the tab coming back),
 * when the runner records a verdict and when the outbox sends an attempt — the server then
 * moves the exercise's cards. The last answer stays on screen while a new one is read; `null`
 * until the first, or when nothing could be read.
 */
export function useDueExercises(nonce: number): LoadedDueExercises | null {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const uiLanguage = useUiLanguage();
  const [state, setState] = useState<LoadedDueExercises | null>(null);
  const [bump, setBump] = useState(0);

  useEffect(() => mistakeOverlayStore.subscribe(() => setBump(n => n + 1)), []);
  useEffect(() => {
    let pending = exerciseOutboxStore.pendingCount;
    return exerciseOutboxStore.subscribe(() => {
      const now = exerciseOutboxStore.pendingCount;
      if (now < pending) setBump(n => n + 1);
      pending = now;
    });
  }, []);

  useEffect(() => {
    if (!userId) {
      setState(null);
      return;
    }
    let live = true;
    loadDueExercises(userId, uiLanguage)
      .then(result => live && setState(result))
      .catch(e => {
        console.warn('[DueExercises] Failed to load:', e);
        if (live) setState(null);
      });
    return () => {
      live = false;
    };
  }, [userId, uiLanguage, nonce, bump]);

  return state;
}
