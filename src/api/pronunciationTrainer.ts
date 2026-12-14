import { apiClient } from './client';
import { isRecord, isString } from './guards';

/* ─────────────────────────────────────────────────────────────────────────
 * The pronunciation trainer of a reading (platform plan 95, step 4; VoxOrd phase 2).
 *
 * exercise-engine `GET /exercises/:exerciseId/attempts/:attemptId/trainer` — the words to
 * practise (weak first, function words left out: Q1, Q2) — and
 * `GET …/trainer/words/:word/reference?itemId=` — the word alone by Azure Finn, made once for
 * everyone (Q4–Q7): a signed link to a WAV with silence trimmed, its length, waveform and sounds
 * on its own time axis, or `none` with why. A try is the existing `sentence-checks` with the word
 * as the sentence (`api/sentenceCheck.ts`). Copied from the engine's DTOs by hand; an answer this
 * file cannot read in full is no answer.
 * ────────────────────────────────────────────────────────────────────── */

const trainerPath = (exerciseId: string, attemptId: string) =>
  `/api/v1/exercises/${exerciseId}/attempts/${attemptId}/trainer`;

/** The first reference of a word is synthesized while the learner waits: a few seconds. */
const REFERENCE_TIMEOUT_MS = 30000;

export interface TrainerWord {
  /** The prompt (passage) the word is in. */
  itemId: string;
  /** Lower case, as the review names it. */
  word: string;
  /** The last machine review of this exercise found it unclear or remarked its sound. */
  weak: boolean;
}

export interface TrainerWords {
  language: string;
  words: TrainerWord[];
}

/** One sound of the reference, ms from the start of the trimmed clip. */
export interface TimedSound {
  /** IPA; empty where the readings differ — timed, not named. */
  symbol: string;
  startMs: number;
  durationMs: number;
  /** The syllable of the word the sound is in, 0-based; absent from a clip kept before plan 91, Ф4. */
  syllable?: number;
  /** The sound's card (`nb:kj`). */
  atomRef?: string;
}

export type TrainerReference =
  | {
      status: 'ok';
      word: string;
      clipUrl: string;
      durationMs: number;
      /** Loudness over the clip, loudest = 1. */
      peaks: number[];
      /** Null when the clip's sounds could not be aligned. */
      sounds: TimedSound[] | null;
      tone: 1 | 2 | null;
    }
  | {
      status: 'none';
      word: string;
      /** `tone_mismatch`, `tone_unsure`, `not_in_lexicon`, `tone_ambiguous`, `not_a_word`, … */
      reason: string;
      tone: 1 | 2 | null;
    };

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const toneOf = (v: unknown): 1 | 2 | null => (v === 1 || v === 2 ? v : null);

export function parseTrainerWords(raw: unknown): TrainerWords | null {
  if (!isRecord(raw) || !isString(raw.language) || !Array.isArray(raw.words)) return null;
  const words: TrainerWord[] = [];
  for (const entry of raw.words) {
    if (!isRecord(entry) || !isString(entry.itemId) || !isString(entry.word) || entry.word === '') continue;
    words.push({ itemId: entry.itemId, word: entry.word, weak: entry.weak === true });
  }
  return { language: raw.language, words };
}

/** The sounds of a clip in order; any one unreadable — no sounds at all, never half of them. */
export function parseTimedSounds(raw: unknown): TimedSound[] | null {
  if (!Array.isArray(raw)) return null;
  const sounds: TimedSound[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || !isString(entry.symbol) || !isNumber(entry.startMs) || !isNumber(entry.durationMs)) {
      return null;
    }
    sounds.push({
      symbol: entry.symbol,
      startMs: entry.startMs,
      durationMs: entry.durationMs,
      ...(isNumber(entry.syllable) ? { syllable: entry.syllable } : {}),
      ...(isString(entry.atomRef) && entry.atomRef !== '' ? { atomRef: entry.atomRef } : {}),
    });
  }
  return sounds;
}

export function parseTrainerReference(raw: unknown): TrainerReference | null {
  if (!isRecord(raw) || !isString(raw.word)) return null;
  const tone = toneOf(raw.tone);
  if (raw.status === 'none') {
    return { status: 'none', word: raw.word, reason: isString(raw.reason) ? raw.reason : 'unknown', tone };
  }
  if (raw.status !== 'ok' || !isString(raw.clipUrl) || !isNumber(raw.durationMs) || raw.durationMs <= 0) return null;
  const peaks = Array.isArray(raw.peaks) ? raw.peaks.filter(isNumber) : [];
  return {
    status: 'ok',
    word: raw.word,
    clipUrl: raw.clipUrl,
    durationMs: raw.durationMs,
    peaks,
    sounds: parseTimedSounds(raw.sounds),
    tone,
  };
}

export class TrainerUnreadableError extends Error {
  constructor() {
    super('The trainer answer could not be read');
    this.name = 'TrainerUnreadableError';
  }
}

export async function fetchTrainerWords(exerciseId: string, attemptId: string): Promise<TrainerWords> {
  const answer = parseTrainerWords(await apiClient.get<unknown>(trainerPath(exerciseId, attemptId)));
  if (answer === null) throw new TrainerUnreadableError();
  return answer;
}

export async function fetchTrainerReference(
  exerciseId: string,
  attemptId: string,
  itemId: string,
  word: string,
): Promise<TrainerReference> {
  const answer = parseTrainerReference(
    await apiClient.get<unknown>(
      `${trainerPath(exerciseId, attemptId)}/words/${encodeURIComponent(word)}/reference`,
      { query: { itemId }, timeoutMs: REFERENCE_TIMEOUT_MS },
    ),
  );
  if (answer === null) throw new TrainerUnreadableError();
  return answer;
}
