import { ApiError, apiClient } from './client';
import { isRecord, isString, stringOrNull } from './guards';
import { isServerOutOfReach } from './isNetworkError';
import { isLocalAttempt } from './exercises';

/* ─────────────────────────────────────────────────────────────────────────
 * «Check» before hand-in — the rehearsal with a model (platform plan 84, VoxOrd step 7).
 *
 * exercise-engine `POST /exercises/:exerciseId/attempts/:attemptId/check` and organization-
 * service `GET /schools/:id/ai-precheck`; the contract is plan 84 «Ход работ», rows 4 and 5,
 * copied here by hand. A rehearsal changes nothing: the attempt stays `in_progress`, no event
 * goes out, no card is rated and no progress moves — only the hand-in does that.
 *
 * Silence instead of invention (plan 48 §6.4): an answer this file cannot read in full is no
 * answer at all. Fields are copied one by one, so nothing added upstream reaches the screen.
 * ────────────────────────────────────────────────────────────────────── */

const checkPath = (exerciseId: string, attemptId: string) =>
  `/api/v1/exercises/${exerciseId}/attempts/${attemptId}/check`;
const settingPath = (schoolId: string) => `/api/v1/schools/${schoolId}/ai-precheck`;

/** The engine waits on a model for up to 110 s; the gateway gives it 120 (plan 84, step 5). */
const CHECK_TIMEOUT_MS = 125000;

export type FeedbackKind = 'grammar' | 'lexis' | 'spelling' | 'pronunciation' | 'fluency' | 'content';

/**
 * The rule a remark is about (plan 85, step 7) — only one the learner has reached in the
 * course. `in_queue`: the learner has a card, and the server has already pulled it closer;
 * `covered`: reached, no card.
 */
export interface FeedbackAtom {
  atomId: string;
  status: 'in_queue' | 'covered';
  ruleTitle: string;
  title: string;
}

export interface FeedbackItem {
  kind: FeedbackKind;
  original: string | null;
  suggestion: string | null;
  explanation: string;
  severity: 'minor' | 'major';
  atom: FeedbackAtom | null;
  /** A remark filed under a sound (`nb:kj`, plan 86): its card explains how to make it (platform plan 91, 1.8-104). */
  soundAtomId: string | null;
}

/** One sound of a heard word (plan 88; times — plan 95, step 3). */
export interface FeedbackPhoneme {
  /** IPA; empty where the word's readings differ in it. */
  symbol: string;
  accuracy: number | null;
  /** ms from the start of the recording; null in older answers. */
  startMs: number | null;
  durationMs: number | null;
  /** The syllable of the word the sound is in, 0-based; absent from older answers. */
  syllable?: number;
  /** The sound's card (`nb:kj`) when the server names the sound. */
  atomRef?: string;
}

export interface FeedbackWord {
  text: string;
  passageIndex: number | null;
  /** 0–100; null when the provider gave no pronunciation scores. */
  accuracy: number | null;
  /**
   * Where the word was heard, ms from the start of the recording, and its sounds — present only
   * when the answer carried them (the pronunciation trainer draws them; other screens do not).
   */
  startMs?: number;
  endMs?: number;
  phonemes?: FeedbackPhoneme[];
}

/** The model's reading of the work (platform `AiFeedback`, minus what the phone does not draw). */
export interface Feedback {
  summary: string;
  items: FeedbackItem[];
  words: FeedbackWord[];
}

/** What the school's limits leave. `null` — no limit, or not read. */
export interface PrecheckRemaining {
  exercise: number | null;
  learnerChecksApprox: number | null;
}

export type PrecheckAi =
  | { status: 'ok' }
  /**
   * `exercise_limit`, `learner_limit`, `pool_empty`, `unaskable`, `not_available`, … A
   * `pool_empty` may name when the payer's allowance renews (`periodEnd`, platform plan 96,
   * step 5); null when it did not, or the value is not a date. `detail` says what an
   * `unaskable` lacked: `empty_answer`, or `ai_off` / `no_checks` / `machine_cannot_check` —
   * the author left nothing for a model to read (platform plan 91, 1.8-62).
   */
  | { status: 'refused'; reason: string; detail: string | null; periodEnd: string | null }
  | { status: 'failed'; errorCode: string }
  /** `key_settles`, or why this school's learner cannot ask a model. */
  | { status: 'not_asked'; reason: string };

export interface ReadingPrompt {
  itemId: string;
  percent: number;
  passed: boolean;
}

export interface PrecheckResult {
  /** The course of the attempt; what «add the rule to review» is asked with. */
  courseId: string | null;
  /** The free, key-based half (`error_correction`, `translate_*`); the template reads it. */
  selfCheck: unknown | null;
  ai: PrecheckAi;
  feedback: Feedback | null;
  /** `read_aloud`: how much of each passage the speech model heard read. */
  reading: { passPercent: number; prompts: ReadingPrompt[] } | null;
  remaining: PrecheckRemaining | null;
}

/** A sound atom's natural key (`nb:kj`, plan 86) — anything else is no card to open. As the web's `parseSoundAtom`. */
function parseSoundAtom(raw: unknown): string | null {
  if (!isRecord(raw) || raw.atomType !== 'sound' || !isString(raw.atomId)) return null;
  return /^[a-z]{2,3}:[a-z0-9_]+$/.test(raw.atomId) ? raw.atomId : null;
}

/** Null unless all four fields are readable: half a rule is no rule to offer. */
function parseAtom(raw: unknown): FeedbackAtom | null {
  if (!isRecord(raw) || raw.atomType !== 'grammar_rule_atom' || !isString(raw.atomId)) return null;
  if ((raw.status !== 'in_queue' && raw.status !== 'covered') || !isString(raw.ruleTitle) || !isString(raw.title)) {
    return null;
  }
  return { atomId: raw.atomId, status: raw.status, ruleTitle: raw.ruleTitle, title: raw.title };
}

const KINDS: readonly string[] = ['grammar', 'lexis', 'spelling', 'pronunciation', 'fluency', 'content'];

const numberOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

function parsePhonemes(raw: unknown): FeedbackPhoneme[] {
  const out: FeedbackPhoneme[] = [];
  for (const entry of Array.isArray(raw) ? raw : []) {
    if (!isRecord(entry) || !isString(entry.symbol)) continue;
    out.push({
      symbol: entry.symbol,
      accuracy: numberOrNull(entry.accuracy),
      startMs: numberOrNull(entry.startMs),
      durationMs: numberOrNull(entry.durationMs),
      ...(typeof entry.syllable === 'number' ? { syllable: entry.syllable } : {}),
      ...(isString(entry.atomRef) && entry.atomRef !== '' ? { atomRef: entry.atomRef } : {}),
    });
  }
  return out;
}

export function parseFeedback(raw: unknown): Feedback | null {
  if (!isRecord(raw) || !isString(raw.summary) || !Array.isArray(raw.items)) return null;
  const items: FeedbackItem[] = [];
  for (const entry of raw.items) {
    if (!isRecord(entry) || !isString(entry.explanation) || !KINDS.includes(String(entry.kind))) continue;
    items.push({
      kind: entry.kind as FeedbackKind,
      original: stringOrNull(entry.original),
      suggestion: stringOrNull(entry.suggestion),
      explanation: entry.explanation,
      severity: entry.severity === 'major' ? 'major' : 'minor',
      atom: parseAtom(entry.atomRef),
      soundAtomId: parseSoundAtom(entry.atomRef),
    });
  }
  const words: FeedbackWord[] = [];
  for (const entry of Array.isArray(raw.words) ? raw.words : []) {
    if (!isRecord(entry) || !isString(entry.text)) continue;
    const word: FeedbackWord = {
      text: entry.text,
      passageIndex: typeof entry.passageIndex === 'number' ? entry.passageIndex : null,
      accuracy: typeof entry.accuracy === 'number' ? entry.accuracy : null,
    };
    const startMs = numberOrNull(entry.startMs);
    const endMs = numberOrNull(entry.endMs);
    if (startMs !== null && endMs !== null && endMs > startMs) {
      word.startMs = startMs;
      word.endMs = endMs;
    }
    const phonemes = parsePhonemes(entry.phonemes);
    if (phonemes.length > 0) word.phonemes = phonemes;
    words.push(word);
  }
  return { summary: raw.summary, items, words };
}

/** A refusal's `periodEnd` (platform plan 96, step 5): an ISO date, else null. */
export function periodEndOf(raw: Record<string, unknown>): string | null {
  return isString(raw.periodEnd) && !Number.isNaN(Date.parse(raw.periodEnd)) ? raw.periodEnd : null;
}

function parseAi(raw: unknown): PrecheckAi | null {
  if (!isRecord(raw)) return null;
  switch (raw.status) {
    case 'ok':
      return { status: 'ok' };
    case 'refused':
      return {
        status: 'refused',
        reason: isString(raw.reason) ? raw.reason : 'unknown',
        detail: isString(raw.detail) ? raw.detail : null,
        periodEnd: periodEndOf(raw),
      };
    case 'failed':
      return { status: 'failed', errorCode: isString(raw.errorCode) ? raw.errorCode : 'unknown' };
    case 'not_asked':
      return { status: 'not_asked', reason: isString(raw.reason) ? raw.reason : 'unknown' };
    default:
      return null;
  }
}

function parseRemaining(raw: unknown): PrecheckRemaining | null {
  if (!isRecord(raw)) return null;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : null);
  return { exercise: count(raw.exercise), learnerChecksApprox: count(raw.learnerChecksApprox) };
}

function parseReading(raw: unknown): PrecheckResult['reading'] {
  if (!isRecord(raw) || typeof raw.passPercent !== 'number' || !Array.isArray(raw.prompts)) return null;
  const prompts: ReadingPrompt[] = [];
  for (const entry of raw.prompts) {
    if (!isRecord(entry) || !isString(entry.itemId) || typeof entry.percent !== 'number') continue;
    prompts.push({ itemId: entry.itemId, percent: entry.percent, passed: entry.passed === true });
  }
  return { passPercent: raw.passPercent, prompts };
}

/** Null when the answer is not a check result this app can read. */
export function parsePrecheckResult(raw: unknown): PrecheckResult | null {
  if (!isRecord(raw)) return null;
  const ai = parseAi(raw.ai);
  if (ai === null) return null;
  return {
    courseId: stringOrNull(raw.courseId),
    selfCheck: raw.selfCheck ?? null,
    ai,
    feedback: ai.status === 'ok' ? parseFeedback(raw.feedback) : null,
    reading: parseReading(raw.reading),
    remaining: parseRemaining(raw.remaining),
  };
}

/** Raised when the rehearsal cannot run at all: the attempt lives on the phone, or the reply is unreadable. */
export class PrecheckUnavailableError extends Error {
  constructor(readonly reason: 'offline' | 'unreadable') {
    super(`Check unavailable: ${reason}`);
  }
}

/**
 * Check the work in progress. `draftAnswer` is the shape a submission has. A refusal of the
 * school or the plan (403 `PRECHECK_NOT_AVAILABLE`, 503 `PRECHECK_ACCESS_UNKNOWN`) arrives as
 * the `ApiError` it is; everything the model itself can answer is a 200 with `ai.status`.
 */
export async function checkAttempt(
  exerciseId: string,
  attemptId: string,
  draftAnswer: unknown,
): Promise<PrecheckResult> {
  // An attempt started offline exists only on this phone: the server has never heard of it.
  if (isLocalAttempt(attemptId)) throw new PrecheckUnavailableError('offline');
  const result = parsePrecheckResult(
    await apiClient.post<unknown>(
      checkPath(exerciseId, attemptId),
      { draftAnswer },
      { timeoutMs: CHECK_TIMEOUT_MS },
    ),
  );
  if (result === null) throw new PrecheckUnavailableError('unreadable');
  return result;
}

export interface PrecheckSetting {
  enabled: boolean;
}

/**
 * Whether the school lets its learners rehearse. Throws only when the server is out of reach,
 * so a kept answer stays; any other failure is `null` — no rehearsal is drawn.
 */
export async function getPrecheckSetting(schoolId: string): Promise<PrecheckSetting | null> {
  try {
    const raw = await apiClient.get<unknown>(settingPath(schoolId));
    return isRecord(raw) && typeof raw.enabled === 'boolean' ? { enabled: raw.enabled } : null;
  } catch (e) {
    if (isServerOutOfReach(e) || !(e instanceof ApiError)) throw e;
    return null;
  }
}
