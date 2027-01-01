import { useState, useCallback, useEffect, useRef } from 'react';
import { countWaitingWords, getNextWord, getUpcomingSounds, getWordForms, Word } from '../db/words';
import { prefetchWordSounds } from '../services/wordPlayer';
import { PREFETCH_AHEAD } from './useWordSound';
import { sessionRepository } from '../repositories/SessionRepository';
import { userRepository } from '../repositories/UserRepository';
import { activityRepository } from '../repositories/ActivityRepository';
import { DeepSessionWord } from './useDeepSession';
import { createDirectionPicker, type CardDirection } from '../lib/cardDirection';
import { isExperimentOn } from '../lib/experiments';
import { currentTranslationLanguage } from '../lib/translationLanguage';
import { cardStateRepository } from '../repositories/CardStateRepository';
import { wordExampleRepository } from '../repositories/WordExampleRepository';
import { settingsStore } from '../store/settingsStore';
import type { ExerciseTracking } from './exerciseTracking';

export type SwipeDirection = 'left' | 'right';
export type FlashcardMode = 'assessment' | 'review';

/** The example sentence on the back of a card. */
export interface CardExample {
  sentence: string;
  translation: string | null;
}

interface Card {
  word: Word;
  direction: CardDirection;
  example: CardExample | null;
}

export interface UseCardResult {
  word: Word | null;
  direction: CardDirection;
  example: CardExample | null;
  /** The sitting stopped at «Cards per session» with more words still waiting. */
  limitReached: boolean;
  /** Cards this sitting holds at most. */
  limit: number;
  isLoading: boolean;
  isEmpty: boolean;
  isFlipped: boolean;
  sessionId: number | null;
  /** Cards decided so far this sitting. */
  answered: number;
  /** Cards in the sitting: the fixed queue's length, or the words waiting up to `limit`; null until counted. */
  total: number | null;
  onSwipe: (direction: SwipeDirection) => Promise<void>;
  onFlip: () => void;
}

// Convert DeepSessionWord to the Word shape a card takes
function toWord(dsw: DeepSessionWord): Word {
  return {
    id: dsw.wordId,
    word: dsw.word,
    translation: dsw.translation,
    languageCode: dsw.languageCode,
    audioMediaId: dsw.audioMediaId,
    platformItemId: dsw.platformItemId ?? null,
    status: 'new',
    partOfSpeech: dsw.partOfSpeech ?? null,
    gender: dsw.gender ?? null,
    level: null,
    ordbokenUrl: null,
    imageUrl: null,
    forms: [],
  } as unknown as Word;
}

/**
 * Which way round the word goes and what its back shows. Neither is worth losing a card over:
 * a read that fails leaves a plain forward card.
 */
async function toCard(
  word: Word,
  deckId: number,
  pick: ReturnType<typeof createDirectionPicker>,
): Promise<Card> {
  const reverseAllowed = isExperimentOn('reverseCards', settingsStore.get('experiments'));
  const [familiar, examples, forms] = await Promise.all([
    reverseAllowed
      ? cardStateRepository.isFamiliar(word.id, deckId).catch(e => {
          console.warn('[Cards] State of the word not read:', e);
          return false;
        })
      : false,
    wordExampleRepository.getForWord(word.id, currentTranslationLanguage()).catch(e => {
      console.warn('[Cards] Example not read:', e);
      return [];
    }),
    // A word of the deep session's queue comes without its forms.
    word.forms?.length
      ? word.forms
      : getWordForms(word.id).catch(e => {
          console.warn('[Cards] Forms not read:', e);
          return [];
        }),
  ]);
  const example = examples[0];
  return {
    word: { ...word, forms },
    direction: pick(word.id, familiar, reverseAllowed),
    example: example
      ? { sentence: example.sentence, translation: example.translation }
      : null,
  };
}

export function useCard(
  deckId: number,
  mode: FlashcardMode = 'assessment',
  overrideWords?: DeepSessionWord[],
  onDeepDone?: (weakIds: number[], correctCount: number) => void,
  tracking?: ExerciseTracking,
): UseCardResult {
  const [card, setCard] = useState<Card | null>(null);
  const word = card?.word ?? null;
  const [limitReached, setLimitReached] = useState(false);
  // Read once: a sitting keeps the size it started with.
  const limit = useRef(settingsStore.get('cardsPerSession')).current;
  const pickRef = useRef(createDirectionPicker());
  const [isLoading, setIsLoading] = useState(true);
  const [isEmpty, setIsEmpty] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [answered, setAnswered] = useState(0);
  const [waiting, setWaiting] = useState<number | null>(null);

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
            const prepared = await toCard(toWord(first), deckId, pickRef.current);
            if (cancelled) return;
            setCard(prepared);
            shownAtRef.current = Date.now();
          }
          setIsLoading(false);
        }
      } else {
        // Normal mode — load from DB
        countWaitingWords(deckId).then(
          n => {
            if (!cancelled) setWaiting(Math.min(n, limit));
          },
          e => console.warn('[Cards] Waiting words not counted:', e),
        );
        const first = await getNextWord(deckId);
        if (!cancelled) {
          if (!first) {
            setIsEmpty(true);
          } else {
            const prepared = await toCard(first, deckId, pickRef.current);
            if (cancelled) return;
            setCard(prepared);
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
          setCard(await toCard(toWord(next), deckId, pickRef.current));
          setIsFlipped(false);
          shownAtRef.current = Date.now();
        }
      } else {
        const next = await getNextWord(deckId, seenRef.current);
        const full = seenRef.current.length >= limit;
        if (!next || full) {
          setLimitReached(!!next);
          setIsEmpty(true);
          if (sessionId) await finishSession(sessionId);
        } else {
          setCard(await toCard(next, deckId, pickRef.current));
          setIsFlipped(false);
          shownAtRef.current = Date.now();
        }
      }
    },
    [deckId, sessionId, isDeepMode, finishSession, onDeepDone, limit],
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
    direction: card?.direction ?? 'forward',
    example: card?.example ?? null,
    limitReached,
    limit,
    isLoading,
    isEmpty,
    isFlipped,
    sessionId,
    answered,
    total: overrideWords ? overrideWords.length : waiting,
    onSwipe,
    onFlip,
  };
}
