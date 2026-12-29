import { useState, useCallback, useEffect, useRef } from 'react';
import { getNextWord, getUpcomingSounds, Word } from '../db/words';
import { prefetchWordSounds } from '../services/wordPlayer';
import { PREFETCH_AHEAD } from './useWordSound';
import { sessionRepository } from '../repositories/SessionRepository';
import { userRepository } from '../repositories/UserRepository';
import { activityRepository } from '../repositories/ActivityRepository';
import { DeepSessionWord } from './useDeepSession';
import type { ExerciseTracking } from './exerciseTracking';

export type SwipeDirection = 'left' | 'right';
export type FlashcardMode = 'assessment' | 'review';

export interface UseCardResult {
  word: Word | null;
  isLoading: boolean;
  isEmpty: boolean;
  isFlipped: boolean;
  sessionId: number | null;
  /** Cards decided so far this sitting. */
  answered: number;
  /** Cards in the sitting when it is a fixed queue (the deep session's phase); else null. */
  total: number | null;
  onSwipe: (direction: SwipeDirection) => Promise<void>;
  onFlip: () => void;
}

// Convert DeepSessionWord to Word shape for FlipCard compatibility
function toWord(dsw: DeepSessionWord): Word {
  return {
    id: dsw.wordId,
    word: dsw.word,
    translation: dsw.translation,
    languageCode: dsw.languageCode,
    audioMediaId: dsw.audioMediaId,
    status: 'new',
    partOfSpeech: null,
    gender: null,
    level: null,
    ordbokenUrl: null,
    imageUrl: null,
    forms: [],
  } as unknown as Word;
}

export function useCard(
  deckId: number,
  mode: FlashcardMode = 'assessment',
  overrideWords?: DeepSessionWord[],
  onDeepDone?: (weakIds: number[], correctCount: number) => void,
  tracking?: ExerciseTracking,
): UseCardResult {
  const [word, setWord] = useState<Word | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEmpty, setIsEmpty] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [answered, setAnswered] = useState(0);

  const totalRef = useRef(0);
  const correctRef = useRef(0);
  const shownAtRef = useRef<number>(Date.now());
  const weakIdsRef = useRef<Set<number>>(new Set());
  const queueRef = useRef<DeepSessionWord[]>([]);
  // Words already shown this sitting. Needed because the schedule is written
  // once at session end (Step 9.5), so an answered word is still due and would
  // otherwise be handed back immediately.
  const seenRef = useRef<number[]>([]);
  const isDeepMode = !!overrideWords;
  // Read through a ref so a caller passing an inline object does not need to
  // memoize it just to keep onSwipe stable.
  const trackingRef = useRef(tracking);
  trackingRef.current = tracking;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setIsLoading(true);

      // In review mode — no session needed
      const sid =
        mode === 'assessment'
          ? await sessionRepository.create(
              isDeepMode ? 'deep' : 'quick',
              deckId,
            )
          : null;

      if (!cancelled) setSessionId(sid);

      if (isDeepMode && overrideWords) {
        // Deep mode — use provided words as queue
        queueRef.current = [...overrideWords].sort(() => Math.random() - 0.5);
        const first = queueRef.current.shift();
        if (!cancelled) {
          if (!first) {
            setIsEmpty(true);
          } else {
            setWord(toWord(first));
            shownAtRef.current = Date.now();
          }
          setIsLoading(false);
        }
      } else {
        // Normal mode — load from DB
        const first = await getNextWord(deckId);
        if (!cancelled) {
          if (!first) {
            setIsEmpty(true);
          } else {
            setWord(first);
            shownAtRef.current = Date.now();
          }
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckId]);

  // The sounds of the cards coming up are fetched while this one is on screen (plan 106, Р3).
  useEffect(() => {
    if (!word) return;
    let cancelled = false;
    (async () => {
      const ahead = isDeepMode
        ? queueRef.current.slice(0, PREFETCH_AHEAD).map(w => ({
            text: w.word,
            language: w.languageCode,
            audioMediaId: w.audioMediaId,
          }))
        : await getUpcomingSounds(deckId, [...seenRef.current, word.id], PREFETCH_AHEAD);
      if (!cancelled) await prefetchWordSounds(ahead);
    })().catch(e => console.warn('[Cards] Sounds not fetched ahead:', e));
    return () => {
      cancelled = true;
    };
  }, [word, deckId, isDeepMode]);

  const finishSession = useCallback(
    async (sid: number) => {
      // In review mode — no session to finish
      if (mode !== 'assessment') return;

      const xp = await sessionRepository.finish(sid, {
        totalWords: totalRef.current,
        correctAnswers: correctRef.current,
        sessionType: isDeepMode ? 'deep' : 'quick',
      });
      await userRepository.addXP(xp);
      await activityRepository.recordWords(totalRef.current, xp);
      await userRepository.recordActivity();
    },
    [mode, isDeepMode],
  );

  const loadNext = useCallback(
    async () => {
      if (isDeepMode) {
        const next = queueRef.current.shift();
        if (!next) {
          setIsEmpty(true);
          if (sessionId) await finishSession(sessionId);
          onDeepDone?.(Array.from(weakIdsRef.current), correctRef.current);
        } else {
          setWord(toWord(next));
          setIsFlipped(false);
          shownAtRef.current = Date.now();
        }
      } else {
        const next = await getNextWord(deckId, seenRef.current);
        if (!next) {
          setIsEmpty(true);
          if (sessionId) await finishSession(sessionId);
        } else {
          setWord(next);
          setIsFlipped(false);
          shownAtRef.current = Date.now();
        }
      }
    },
    [deckId, sessionId, isDeepMode, finishSession, onDeepDone],
  );

  const onSwipe = useCallback(
    async (direction: SwipeDirection) => {
      if (!word) return;

      const isCorrect = direction === 'right';
      const responseTimeMs = Date.now() - shownAtRef.current;

      if (mode === 'assessment') {
        // assessment mode — feed the session grader and record session results
        //
        // The swipe is self-report, not a recall test (`isCorrect` is just the
        // direction), so `sessionGrader` refuses to score it alongside measured
        // modes. `gradePersonalWord` accepts it on its own and caps it at GOOD,
        // which is what keeps this screen able to schedule anything at all.
        //
        // Nothing is scheduled here: the session grades every word once when it
        // ends, and awards the per-word XP this used to award per swipe.
        trackingRef.current?.onAnswer?.(word.id, { correct: isCorrect });

        if (sessionId) {
          await sessionRepository.recordResult({
            sessionId,
            wordId: word.id,
            exerciseType: 'flashcard',
            isCorrect,
            responseTimeMs,
          });
        }

        totalRef.current += 1;
        if (isCorrect) {
          correctRef.current += 1;
        } else {
          weakIdsRef.current.add(word.id);
        }
      } else {
        // review mode — only track locally, no DB writes
        totalRef.current += 1;
        if (isCorrect) {
          correctRef.current += 1;
        } else {
          weakIdsRef.current.add(word.id);
        }
      }

      seenRef.current.push(word.id);
      setAnswered(n => n + 1);
      await loadNext();
    },
    [word, sessionId, mode, loadNext],
  );

  const onFlip = useCallback(() => {
    setIsFlipped(prev => !prev);
  }, []);

  return {
    word,
    isLoading,
    isEmpty,
    isFlipped,
    sessionId,
    answered,
    total: overrideWords ? overrideWords.length : null,
    onSwipe,
    onFlip,
  };
}
