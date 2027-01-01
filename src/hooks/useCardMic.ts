import { useCallback, useState } from 'react';
import { ApiError } from '../api/client';
import { checkWord, type WordCheckAnswer } from '../api/wordChecks';
import { retryNotReady } from '../lib/retryNotReady';
import { scoreOf, type WordScore } from '../lib/wordScore';
import { createNativeRecorder, type RecorderPort } from '../services/recorder';
import type { WordChecks } from './useWordCheckAccess';
import { useWordTake, type Take, type TakeOutcome, type TakePhase } from './useWordTake';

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
  /** Whether the next press is scored; false — it only records, to be listened to (`byEar`). */
  checked: boolean;
  /** The last take, to play back; null until there is one. */
  take: Take | null;
  phase: TakePhase;
  score: WordScore | null;
  note: CardMicNote | null;
  press: () => void;
}

/** The server says so when media has not converted the take yet; the same one is sent again. */
const hear = (vocabularyItemId: string, assetId: string) =>
  retryNotReady(
    () => checkWord(vocabularyItemId, assetId),
    answer => answer.status === 'failed' && answer.errorCode === 'recording_not_ready',
  );

/**
 * The microphone on the back of a card (platform plan 106, К4): one press records, the take ends by
 * itself, the score comes back. It decides nothing about the word: how it is said and whether it is
 * known are two things (Р7). `silence` stops the word's own sound, which the take would record.
 *
 * The pronunciation mode uses it too (К6), with `byEar`: where a word cannot be checked — no
 * network, no credits, a word only this phone has — a press still records it, for the learner to
 * compare with the sample by ear.
 */
export function useCardMic({
  vocabularyItemId,
  language,
  checks,
  silence,
  byEar = false,
  createPort = createNativeRecorder,
}: {
  /** The platform's id of the word; a word only this phone has is not known to the server. */
  vocabularyItemId: string | null | undefined;
  language: string | null | undefined;
  checks: WordChecks;
  silence: () => void;
  byEar?: boolean;
  /** For tests: a microphone that is not the phone's. */
  createPort?: () => RecorderPort;
}): CardMic {
  const [score, setScore] = useState<WordScore | null>(null);
  const [note, setNote] = useState<CardMicNote | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  /** This word was tried as often as a day allows. */
  const [limited, setLimited] = useState(false);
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
          setTake(outcome.take);
          return setNote('failed');
        case 'recorded':
          return setTake(outcome.take);
        case 'checked':
          break;
      }
      setTake(outcome.take);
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
          setLimited(true);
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

  const checked = !!vocabularyItemId && !limited && checks.offeredFor(language);

  const press = useCallback(() => {
    if (phase === 'rec') {
      void finish();
      return;
    }
    if (phase !== 'idle' || !(checked || byEar)) return;
    silence();
    setScore(null);
    setNote(null);
    setTake(null);
    void begin(
      checked && vocabularyItemId
        ? {
            owner: { vocabularyItemId },
            filename: mimeType => `word.${mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : 'm4a'}`,
            check: assetId => hear(vocabularyItemId, assetId),
            onOutcome: settle,
          }
        : { onOutcome: settle },
    );
  }, [phase, checked, byEar, vocabularyItemId, silence, begin, finish, settle]);

  return { shown: byEar || checked || phase !== 'idle', checked, take, phase, score, note, press };
}
