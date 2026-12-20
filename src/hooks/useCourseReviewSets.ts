import { useCallback, useEffect, useState } from 'react';
import { isNetworkError } from '../api/isNetworkError';
import { loadCourseReviewSets, type CourseReviewOverview } from '../lib/courseReviewLoader';
import { useTranslationLanguage } from './useAccountPrefs';
import { importVocabularyListById } from '../lib/importVocabularyList';

/**
 * Loads the server due queue, resolves it against the imported decks and
 * returns the one review session to run (platform plan 91, 1.8-162, А).
 *
 * Not cached through `useSwrResource`: a due queue is the one thing that must
 * never be painted stale — showing yesterday's due words would have the user
 * drill cards that are no longer due and reschedule them wrongly.
 */

export interface CourseReviewSetsState {
  loading: boolean;
  error: boolean;
  offline: boolean;
  overview: CourseReviewOverview | null;
  reload: () => void;
}

export interface CourseReviewSetsOptions {
  /** Only this deck's words — a word set's own «Повторити» (Г). */
  onlyDeckId?: number;
  /**
   * Online, import the lists due words sit in but the phone lacks before the session
   * is built (В). Only the review session asks: counts elsewhere stay read-only.
   */
  importMissing?: boolean;
}

export function useCourseReviewSets(
  options: CourseReviewSetsOptions = {},
): CourseReviewSetsState {
  const { onlyDeckId, importMissing = false } = options;
  const translationLanguage = useTranslationLanguage();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [offline, setOffline] = useState(false);
  const [overview, setOverview] = useState<CourseReviewOverview | null>(null);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(false);
      setOffline(false);
      try {
        // The cards' fronts (word, NEW previews, list names to import) come in the
        // learner's word-translation language, not the interface's (1.8-174).
        const result = await loadCourseReviewSets({
          language: translationLanguage,
          onlyDeckId,
          importList: importMissing
            ? listId => importVocabularyListById(listId, translationLanguage)
            : undefined,
        });
        if (cancelled) return;
        setOverview(result);
      } catch (e) {
        if (cancelled) return;
        setError(true);
        setOffline(isNetworkError(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [translationLanguage, onlyDeckId, importMissing, nonce]);

  return { loading, error, offline, overview, reload };
}
