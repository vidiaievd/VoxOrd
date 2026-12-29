import { useState, useCallback, useEffect, useRef } from 'react';
import { useSyncState } from './useSyncState';
import Tts from 'react-native-tts';
import { sessionRepository } from '../repositories/SessionRepository';
import { wordModeStrengthRepository } from '../repositories/WordModeStrengthRepository';
import { listeningRepository } from '../repositories/ListeningRepository';
import type { ExerciseTracking } from './exerciseTracking';
import {
  deckOfWord,
  scopeKey,
  sessionDeckId,
  type DrillScope,
} from '../repositories/drillScope';
import { wordSetKey } from './wordSetKey';
import { usePrefetchWordSounds } from './useWordSound';
import { wordPlayer } from '../services/wordPlayer';
import type { WordSoundSource } from '../services/wordAudio';

export interface ListeningQuestion {
  wordId: number;
  word: string;
  languageCode?: string;
  audioMediaId?: string | null;
  correctAnswer: string;
  options: string[];
}

export type TtsStatus = 'initializing' | 'ready' | 'error' | 'no_engine';

export interface ListeningState {
  questions: ListeningQuestion[];
  currentIndex: number;
  selectedOption: string | null;
  isAnswered: boolean;
  isCorrect: boolean | null;
  correctCount: number;
  isComplete: boolean;
  isSpeaking: boolean;
  ttsStatus: TtsStatus;
  totalWords: number;
}

export interface UseListeningResult {
  state: ListeningState;
  isLoading: boolean;
  speak: () => void;
  selectOption: (option: string) => void;
  next: () => void;
  installTts: () => void;
  sessionId: number | null;
}

const SPEECH_LANG = 'no-NO';
const SPEECH_RATE = 0.5;

const soundOf = (q: ListeningQuestion): WordSoundSource => ({
  text: q.word,
  language: q.languageCode,
  audioMediaId: q.audioMediaId,
});

export function useListening(
  scope: DrillScope,
  overrideWordIds?: number[],
  onComplete?: (correctCount: number) => void,
  tracking?: ExerciseTracking,
): UseListeningResult {
  const [isLoading, setIsLoading] = useState(true);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const queueRef = useRef<ListeningQuestion[]>([]);
  // Read through a ref so an inline tracking object does not destabilise
  // selectOption.
  const trackingRef = useRef(tracking);
  trackingRef.current = tracking;
  const [state, setState] = useSyncState<ListeningState>({
    questions: [],
    currentIndex: 0,
    selectedOption: null,
    isAnswered: false,
    isCorrect: null,
    correctCount: 0,
    isComplete: false,
    isSpeaking: false,
    ttsStatus: 'initializing',
    totalWords: 0,
  });

  // TTS init — unchanged
  useEffect(() => {
    Tts.getInitStatus().then(
      () => {
        Tts.setDefaultLanguage(SPEECH_LANG).catch(() => {
          console.warn('[TTS] no-NO not available, using system default');
        });
        Tts.setDefaultRate(SPEECH_RATE);
        setState(prev => ({ ...prev, ttsStatus: 'ready' }));
      },
      (err: { code?: string }) => {
        if (err.code === 'no_engine') {
          setState(prev => ({ ...prev, ttsStatus: 'no_engine' }));
        } else {
          setState(prev => ({ ...prev, ttsStatus: 'error' }));
        }
      },
    );

    const onStart = () => setState(prev => ({ ...prev, isSpeaking: true }));
    const onFinish = () => setState(prev => ({ ...prev, isSpeaking: false }));
    const onCancel = () => setState(prev => ({ ...prev, isSpeaking: false }));

    Tts.addEventListener('tts-start', onStart);
    Tts.addEventListener('tts-finish', onFinish);
    Tts.addEventListener('tts-cancel', onCancel);

    return () => {
      wordPlayer.stop();
    };
  }, []);

  usePrefetchWordSounds(state.questions.slice(state.currentIndex).map(soundOf));

  // Load questions
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      const [sid, questions] = await Promise.all([
        sessionRepository.create('quick', sessionDeckId(scope)),
        listeningRepository.getQuestionsForDeck(scope, undefined, overrideWordIds),
      ]);
      if (!cancelled) {
        queueRef.current = [...questions];
        setSessionId(sid);
        setState(prev => ({
          ...prev,
          questions,
          totalWords: questions.length,
        }));
        setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey(scope), wordSetKey(overrideWordIds)]);

  // Auto-play when question changes AND tts is ready — unchanged
  useEffect(() => {
    if (
      !isLoading &&
      state.ttsStatus === 'ready' &&
      state.questions.length > 0
    ) {
      const question = state.questions[state.currentIndex];
      if (question) {
        const timer = setTimeout(() => void wordPlayer.say(soundOf(question)), 400);
        return () => clearTimeout(timer);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, state.currentIndex, state.ttsStatus]);

  const speak = useCallback(() => {
    if (state.ttsStatus !== 'ready') return;
    const question = state.questions[state.currentIndex];
    if (!question) return;
    void wordPlayer.say(soundOf(question));
  }, [state.questions, state.currentIndex, state.ttsStatus]);

  const installTts = useCallback(() => {
    Tts.requestInstallEngine();
  }, []);

  const selectOption = useCallback(
    (option: string) => {
      let answered: { wordId: number; isCorrect: boolean } | null = null;

      setState(prev => {
        if (prev.isAnswered) return prev;

        const question = prev.questions[prev.currentIndex];
        const isCorrect = option === question.correctAnswer;
        answered = { wordId: question.wordId, isCorrect };

        wordModeStrengthRepository.recordAnswer(
          question.wordId,
          deckOfWord(scope, question.wordId),
          'listening',
          isCorrect,
        );
        if (sessionId) {
          sessionRepository.recordResult({
            sessionId,
            wordId: question.wordId,
            exerciseType: 'listening',
            isCorrect,
            responseTimeMs: null,
          });
        }

        // If wrong — push to end of queue for retry
        if (!isCorrect) {
          queueRef.current.push(question);
        }

        return {
          ...prev,
          selectedOption: option,
          isAnswered: true,
          isCorrect,
          correctCount: isCorrect ? prev.correctCount + 1 : prev.correctCount,
        };
      });

      // Outside the updater — a re-invoked reducer must not double-count.
      if (answered) {
        const { wordId, isCorrect } = answered;
        trackingRef.current?.onAnswer?.(wordId, { correct: isCorrect });
      }
    },
    [scope, sessionId],
  );

  const next = useCallback(() => {
    let shouldComplete = false;
    let finalCorrectCount = 0;

    wordPlayer.stop();
    setState(prev => {
      const nextIndex = prev.currentIndex + 1;
      const nextQuestion = queueRef.current[nextIndex];
      const isComplete = !nextQuestion;

      if (isComplete && sessionId) {
        sessionRepository.finish(sessionId, {
          totalWords: prev.totalWords,
          correctAnswers: prev.correctCount,
          sessionType: 'quick',
        });
        shouldComplete = true;
        finalCorrectCount = prev.correctCount;
      }

      return {
        ...prev,
        questions: isComplete ? prev.questions : queueRef.current,
        currentIndex: nextIndex,
        selectedOption: null,
        isAnswered: false,
        isCorrect: null,
        isComplete,
      };
    });

    if (shouldComplete) {
      onComplete?.(finalCorrectCount);
    }
  }, [sessionId, onComplete]);

  return { state, isLoading, sessionId, speak, selectOption, next, installTts };
}
