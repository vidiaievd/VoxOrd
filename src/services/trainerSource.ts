import { ApiError } from '../api/client';
import { isLocalAttempt } from '../api/exercises';
import type { RecordingOwner } from '../api/media';
import type { PrecheckResult } from '../api/precheck';
import {
  fetchTrainerReference,
  fetchTrainerWords,
  type TrainerReference,
  type TrainerWord,
  type TrainerWords,
} from '../api/pronunciationTrainer';
import { checkSentence } from '../api/sentenceCheck';
import { checkWordExplained, fetchWordReference } from '../api/wordChecks';
import { tokenize } from '../kernel/text';
import { retryNotReady } from '../lib/retryNotReady';
import type { ScoredWord } from '../lib/wordScore';
import { recordingFilename } from '../screens/ExerciseRunner/templates/readAloud';
import type { TrainerCache } from './trainerCache';

/* ─────────────────────────────────────────────────────────────────────────
 * Where the pronunciation trainer's words come from (platform plan 106, К5). The screen is one;
 * what differs is which words it offers, where their references and checks are asked and what a
 * refusal means: a reading's attempt (plan 95) or a dictionary word opened from its card.
 * ────────────────────────────────────────────────────────────────────── */

export type TrainerMessage =
  | 'exerciseRunner.readAloud.trainer.nothingHeard'
  | 'exerciseRunner.readAloud.trainer.failed'
  | 'exerciseRunner.readAloud.trainer.closed'
  | 'card.say.wordLimit'
  | 'card.say.checksSpent';

export type TrainerLoad = { state: 'ready'; data: TrainerWords } | { state: 'offline' } | { state: 'failed' };

/** What a check's answer means for the screen. */
export interface TryVerdict {
  /** The answer is drawn under the word. */
  keep: boolean;
  error?: TrainerMessage;
  /** No more tries at all: said instead of the button. */
  closed?: TrainerMessage;
}

export interface TrainerSource {
  kind: 'reading' | 'word';
  /** The server never heard of this work: only what the phone kept, and no tries. */
  local: boolean;
  load(cache: TrainerCache): Promise<TrainerLoad>;
  /** The word as its text writes it — «Oslo», not «oslo». */
  written(word: TrainerWord): string;
  reference(word: TrainerWord): Promise<TrainerReference>;
  /** What the recording of a try belongs to. */
  owner: RecordingOwner;
  filename(word: TrainerWord, mimeType: string): string;
  check(word: TrainerWord, assetId: string, explanationLanguage: string): Promise<PrecheckResult>;
  judge(result: PrecheckResult): TryVerdict;
  /** The message that ends the tries after a check that threw; null — ask again. */
  closedBy(error: unknown): TrainerMessage | null;
}

const noSpeech = (result: PrecheckResult) => result.ai.status === 'refused' && result.ai.reason === 'no_speech';

/** The words of a reading's attempt (plan 95). `prompts` is read on every use. */
export function readingTrainerSource(
  exerciseId: string,
  attemptId: string,
  prompts: () => { id: string; text: string }[],
): TrainerSource {
  const local = isLocalAttempt(attemptId);
  const written = (word: TrainerWord) => {
    const text = prompts().find(p => p.id === word.itemId)?.text ?? '';
    return tokenize(text).find(tok => tok.w.toLowerCase() === word.word)?.w ?? word.word;
  };
  return {
    kind: 'reading',
    local,
    async load(cache) {
      const kept = await cache.words(exerciseId);
      if (local) return kept ? { state: 'ready', data: kept } : { state: 'offline' };
      try {
        const data = await fetchTrainerWords(exerciseId, attemptId);
        await cache.keepWords(exerciseId, data);
        return { state: 'ready', data };
      } catch (e) {
        if (kept) return { state: 'ready', data: kept };
        const refused = e instanceof ApiError && e.status !== null && e.status < 500;
        return { state: refused ? 'failed' : 'offline' };
      }
    },
    written,
    reference: word => fetchTrainerReference(exerciseId, attemptId, word.itemId, word.word),
    owner: { attemptId },
    filename: (word, mimeType) => recordingFilename(word.itemId, 0, mimeType),
    check: (word, recordingAssetId, explanationLanguage) =>
      checkSentence(exerciseId, attemptId, {
        itemId: word.itemId,
        sentence: written(word),
        recordingAssetId,
        explanationLanguage,
      }),
    // The server found no voice once the silence was cut; the wave stays (Q3).
    judge: result =>
      noSpeech(result) ? { keep: false, error: 'exerciseRunner.readAloud.trainer.nothingHeard' } : { keep: true },
    closedBy: error =>
      error instanceof ApiError && (error.status === 403 || error.status === 409)
        ? 'exerciseRunner.readAloud.trainer.closed'
        : null,
  };
}

/**
 * The words of one dictionary entry, as its card's last take scored them: the unclear ones first,
 * the clearest of them last, then the rest in the entry's order. Everything is known already, so it
 * opens without asking.
 */
export function wordTrainerSource({
  vocabularyItemId,
  language,
  words,
  onSpent,
  onUnavailable,
}: {
  vocabularyItemId: string;
  /** As the platform names it (`nb`). */
  language: string;
  words: ScoredWord[];
  onSpent: (periodEnd: string | null) => void;
  onUnavailable: () => void;
}): TrainerSource {
  const ordered = [
    ...words.filter(w => w.weak).sort((a, b) => a.score - b.score),
    ...words.filter(w => !w.weak),
  ];
  const written = new Map<string, string>();
  const offered: TrainerWord[] = [];
  for (const { text, weak } of ordered) {
    const word = text.toLowerCase();
    if (written.has(word)) continue;
    written.set(word, text);
    offered.push({ itemId: vocabularyItemId, word, weak });
  }
  return {
    kind: 'word',
    local: false,
    load: async () => ({ state: 'ready', data: { language, words: offered } }),
    written: word => written.get(word.word) ?? word.word,
    reference: word => fetchWordReference(vocabularyItemId, word.word),
    owner: { vocabularyItemId },
    filename: (_word, mimeType) =>
      `word.${mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : 'm4a'}`,
    check: (word, assetId, explanationLanguage) =>
      retryNotReady(
        () => checkWordExplained(vocabularyItemId, word.word, assetId, explanationLanguage),
        answer => answer.ai.status === 'failed' && answer.ai.errorCode === 'recording_not_ready',
      ),
    judge(result) {
      const ai = result.ai;
      if (ai.status === 'ok') return { keep: true };
      if (noSpeech(result) || (ai.status === 'failed' && ai.errorCode === 'recording_inaudible')) {
        return { keep: false, error: 'exerciseRunner.readAloud.trainer.nothingHeard' };
      }
      if (ai.status === 'refused') {
        if (ai.reason === 'attempt_limit') return { keep: false, error: 'card.say.wordLimit' };
        if (ai.reason === 'pool_empty' || ai.reason === 'learner_limit') {
          onSpent(ai.periodEnd);
          return { keep: false, closed: 'card.say.checksSpent' };
        }
        onUnavailable();
      }
      return { keep: false, error: 'exerciseRunner.readAloud.trainer.failed' };
    },
    closedBy: () => null,
  };
}
