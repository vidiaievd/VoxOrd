import { useCallback, useState } from 'react';
import { ApiError } from '../api/client';
import { checkWord, type WordCheckAnswer } from '../api/wordChecks';
import { scoreOf, type WordScore } from '../lib/wordScore';
import { createNativeRecorder, type RecorderPort } from '../services/recorder';
import type { WordChecks } from './useWordCheckAccess';
import { useWordTake, type TakeOutcome, type TakePhase } from './useWordTake';

/** Why there is no score. None of them is the learner's mistake (plan 106 §3, rule 5). */
export type CardMicNote =
  | 'nothingHeard'
  | 'micDenied'
  | 'micMissing'
  | 'failed'
  /** This word was tried as often as a day allows. */
  | 'wordLimit'
  /** The credits ran out on this take. Told here once; the next cards have no microphone. */
  | 'spent';

export interface CardMic {
  /** Whether the button is there. It stays while a take is under way. */
  shown: boolean;
  phase: TakePhase;
  score: WordScore | null;
  note: CardMicNote | null;
  press: () => void;
}

/** The server says so when media has not converted the take yet; the same one is sent again… */
const NOT_READY = 'recording_not_ready';
/** …a few times only: each counts among the word's tries of the day. */
const NOT_READY_RETRIES = 3;
const NOT_READY_WAIT_MS = 700;

async function hear(vocabularyItemId: string, assetId: string): Promise<WordCheckAnswer> {
  for (let tried = 0; ; tried++) {
    const answer = await checkWord(vocabularyItemId, assetId);
    if (answer.status !== 'failed' || answer.errorCode !== NOT_READY || tried >= NOT_READY_RETRIES) return answer;
    await new Promise<void>(resolve => setTimeout(resolve, NOT_READY_WAIT_MS));
  }
}

/**
 * The microphone on the back of a card (platform plan 106, К4): one press records, the take ends by
 * itself, the score comes back. It decides nothing about the word: how it is said and whether it is
 * known are two things (Р7). `silence` stops the word's own sound, which the take would record.
 */
export function useCardMic({
  vocabularyItemId,
  language,
  checks,
  silence,
  createPort = createNativeRecorder,
}: {
  /** The platform's id of the word; a word only this phone has is not known to the server. */
  vocabularyItemId: string | null | undefined;
  language: string | null | undefined;
  checks: WordChecks;
  silence: () => void;
  /** For tests: a microphone that is not the phone's. */
  createPort?: () => RecorderPort;
}): CardMic {
  const [score, setScore] = useState<WordScore | null>(null);
  const [note, setNote] = useState<CardMicNote | null>(null);
  // The room is not listened to between takes: a microphone open through a set of cards nobody
  // asked it for is not «on request» (Р6). The take learns its background by itself.
  const { phase, begin, finish } = useWordTake<WordCheckAnswer>({ createPort, listenToRoom: false });
  const { markSpent, markUnavailable } = checks;

  const settle = useCallback(
    (outcome: TakeOutcome<WordCheckAnswer>) => {
      switch (outcome.kind) {
        case 'mic':
          return setNote(outcome.reason === 'denied' ? 'micDenied' : 'micMissing');
        case 'silent':
          return setNote('nothingHeard');
        case 'interrupted':
          return;
        case 'lost':
          return setNote('failed');
        case 'checkFailed':
          console.warn('[Cards] The word was not checked:', outcome.error instanceof ApiError ? outcome.error.code : outcome.error);
          return setNote('failed');
        case 'checked':
          break;
      }
      const answer = outcome.result;
      if (answer.status === 'ok') {
        const said = scoreOf(answer.text, answer.words);
        setScore(said);
        if (said === null) setNote('nothingHeard');
        return;
      }
      if (answer.status === 'failed') {
        return setNote(answer.errorCode === 'recording_inaudible' ? 'nothingHeard' : 'failed');
      }
      switch (answer.reason) {
        case 'no_speech':
          return setNote('nothingHeard');
        case 'attempt_limit':
          return setNote('wordLimit');
        case 'pool_empty':
        case 'learner_limit':
          markSpent(answer.periodEnd);
          return setNote('spent');
        case 'not_available':
        case 'language_not_supported':
          markUnavailable();
          return setNote('failed');
        default:
          return setNote('failed');
      }
    },
    [markSpent, markUnavailable],
  );

  const press = useCallback(() => {
    if (phase === 'rec') {
      void finish();
      return;
    }
    if (phase !== 'idle' || !vocabularyItemId) return;
    silence();
    setScore(null);
    setNote(null);
    void begin({
      owner: { vocabularyItemId },
      filename: mimeType => `word.${mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : 'm4a'}`,
      check: assetId => hear(vocabularyItemId, assetId),
      onOutcome: settle,
    });
  }, [phase, vocabularyItemId, silence, begin, finish, settle]);

  const offered = !!vocabularyItemId && note !== 'wordLimit' && checks.offeredFor(language);
  return { shown: offered || phase !== 'idle', phase, score, note, press };
}
