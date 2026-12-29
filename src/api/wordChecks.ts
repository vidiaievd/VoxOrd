import { apiClient } from './client';
import { isRecord, isString } from './guards';
import { parseFeedback, periodEndOf, type FeedbackWord } from './precheck';

/* ─────────────────────────────────────────────────────────────────────────
 * A dictionary word said on its card (platform plan 106, К3–К4).
 *
 * exercise-engine `POST /word-checks { vocabularyItemId, recordingAssetId }` and
 * `GET /word-checks/access`. The server reads the word itself, so only its id travels; the take is a
 * `submission_recording` whose `entityId` is that id. Nothing moves on the server: no card, no
 * progress, no score kept, and the take is deleted. `explain` is not sent: on a card nobody reads an
 * explanation, and it costs ten times the check (Р8). Everything the model can answer is a 200.
 * ────────────────────────────────────────────────────────────────────── */

const WORD_CHECKS_PATH = '/api/v1/word-checks';

/** One model call on one word, with the learner looking at the card. */
const WORD_CHECK_TIMEOUT_MS = 30_000;

export type WordCheckAnswer =
  /** `text` is what the take was heard against: the entry without its gaps, brackets and variants. */
  | { status: 'ok'; text: string; words: FeedbackWord[] }
  /**
   * `pool_empty`, `learner_limit` (credits, until `periodEnd`), `attempt_limit` (this word, today),
   * `no_speech`, `not_available`, `language_not_supported`.
   */
  | { status: 'refused'; reason: string; periodEnd: string | null }
  | { status: 'failed'; errorCode: string };

export interface WordCheckAccess {
  available: boolean;
  /** When the credits renew, if they are what is missing. */
  periodEnd: string | null;
  /** Languages whose words are heard, as the platform names them (`nb`). */
  languages: string[];
}

export class WordCheckUnreadableError extends Error {
  constructor() {
    super('The word check answer could not be read');
    this.name = 'WordCheckUnreadableError';
  }
}

/** Null when the answer is not one this app can read. */
export function parseWordCheck(raw: unknown): WordCheckAnswer | null {
  if (!isRecord(raw)) return null;
  switch (raw.status) {
    case 'ok': {
      const feedback = parseFeedback(raw.feedback);
      return feedback === null || !isString(raw.text) ? null : { status: 'ok', text: raw.text, words: feedback.words };
    }
    case 'refused':
      return { status: 'refused', reason: isString(raw.reason) ? raw.reason : 'unknown', periodEnd: periodEndOf(raw) };
    case 'failed':
      return { status: 'failed', errorCode: isString(raw.errorCode) ? raw.errorCode : 'unknown' };
    default:
      return null;
  }
}

export function parseWordCheckAccess(raw: unknown): WordCheckAccess | null {
  if (!isRecord(raw) || typeof raw.available !== 'boolean') return null;
  return {
    available: raw.available,
    periodEnd: periodEndOf(raw),
    languages: Array.isArray(raw.languages) ? raw.languages.filter(isString) : [],
  };
}

export async function checkWord(vocabularyItemId: string, recordingAssetId: string): Promise<WordCheckAnswer> {
  const answer = parseWordCheck(
    await apiClient.post<unknown>(
      WORD_CHECKS_PATH,
      { vocabularyItemId, recordingAssetId },
      { timeoutMs: WORD_CHECK_TIMEOUT_MS },
    ),
  );
  if (answer === null) throw new WordCheckUnreadableError();
  return answer;
}

/** Throws when it is not known now (503, no network) — which is not a «no». */
export async function fetchWordCheckAccess(): Promise<WordCheckAccess> {
  const access = parseWordCheckAccess(await apiClient.get<unknown>(`${WORD_CHECKS_PATH}/access`));
  if (access === null) throw new WordCheckUnreadableError();
  return access;
}
