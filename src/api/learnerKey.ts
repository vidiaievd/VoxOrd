import { criterionNames, type AiReviewMark, type AiReviewRemark } from './aiReview';
import { ApiError, apiClient } from './client';
import { isLocalAttempt } from './exercises';

/* ─────────────────────────────────────────────────────────────────────────
 * The author's answer under closed free-form work, and the learner's own rating of work nobody
 * reviews (platform plan 91, steps 1a.3a / 1a.3c; VoxOrd step 1a.5).
 *
 * exercise-engine `GET /exercises/:exerciseId/attempts/:attemptId` carries `key`, `selfRating`
 * and `selfRatedAt`; `POST …/self-rating { rating }` rates a `NO_REVIEWER` attempt once (409
 * `ALREADY_RATED { rating, ratedAt }` / `NOT_SELF_RATABLE { status }`). Types as the web's
 * `features/student/self-review/types.ts`, read the same way: the key is typed `object` in the
 * engine's contract, so it is read row by row and a shape this file does not know costs the key
 * panel, never the card around it.
 *
 * The key opens by the author's settings (`learner-key.ts` in the engine): `afterGraded` on a
 * verdict or on `NO_REVIEWER`, `afterSubmit` / `onClose` once handed in, `never` not at all. The
 * phone decides nothing itself. Work kept on the phone has no key — the server has not seen it.
 * ────────────────────────────────────────────────────────────────────── */

export interface LearnerKeyCriterion {
  id: string;
  name: string;
  desc: string;
  weight: 1 | 2;
  /** Four level descriptors, weakest first (scores 0–3). */
  levels: [string, string, string, string];
}

export interface WritingTaskKey {
  templateCode: 'writing_task';
  model: string | null;
  points: { id: string; text: string; required: boolean }[];
  rubric: LearnerKeyCriterion[] | null;
}

export interface ErrorCorrectionKey {
  templateCode: 'error_correction';
  items: {
    id: string;
    wrong: string;
    corrected: string;
    alternatives: string[];
    fixes: { wrong: string; fix: string; type: string; note: string }[];
  }[];
}

export interface TranslateKey {
  /** One of the `translate_*` codes. */
  templateCode: string;
  items: { id: string; source: string; target: string; alternatives: string[]; why: string | null }[];
}

export interface ReadAloudKey {
  templateCode: 'read_aloud';
  mode: 'read' | 'monologue' | 'dialogue';
  prompts: { id: string; label: string; text?: string; model?: string }[];
  rubric: LearnerKeyCriterion[] | null;
}

export interface ShortAnswerKey {
  templateCode: 'short_answer';
  questions: { id: string; prompt: string; model: string; why: string }[];
}

export type LearnerKey = WritingTaskKey | ErrorCorrectionKey | TranslateKey | ReadAloudKey | ShortAnswerKey;

/** The learner's own rating (plan 91, 1a.3c). Memory reads it as 90 / 70 / 0. */
export type SelfRating = 'GOOD' | 'HARD' | 'AGAIN';

export const SELF_RATINGS: readonly SelfRating[] = ['GOOD', 'HARD', 'AGAIN'];

/**
 * A model's advisory review of work nobody reviews (platform plan 91, 1.8-91; engine
 * `AdvisoryDto`): a learner whose plan has `ai.review_advisory` hands in free-form work that
 * closes at once as `NO_REVIEWER`; a model reads it and suggests one of the three ratings. The
 * learner's own choice is what reaches memory — the suggestion is highlighted, never chosen.
 *
 * `pending` — the model is reading; `ready` — the review and its suggestion; `unavailable` — no
 * review is coming (refused, failed, or no answer within ten minutes): the learner rates alone.
 */
export type AdvisoryStatus = 'pending' | 'ready' | 'unavailable';

/** A remark of the review, with its place in the engine's list: that is how it is disputed. */
export interface AdvisoryRemark extends AiReviewRemark {
  index: number;
  /** «I said something else»: its rule is not brought back sooner (platform plan 104). */
  disputed: boolean;
}

export type SpeechTaskResult = 'yes' | 'partly' | 'no';

/** «Done / half done / not done» on a speech task, apart from the points (plan 104). */
export interface AdvisorySpeechMark {
  index: number;
  /** The prompt; null — the work as a whole. */
  itemKey: string | null;
  taskKey: string;
  result: SpeechTaskResult;
  reason: string;
  disputed: boolean;
}

export interface AdvisorySpeechWord {
  text: string;
  /** Both recognizers heard it. No remark is ever made on the others. */
  agreed: boolean;
}

export interface AdvisorySpeechPrompt {
  itemId: string;
  /** `unclear` — the speech could not be made out: no marks, and not a zero. */
  status: 'reviewed' | 'unclear';
  words: AdvisorySpeechWord[];
  marks: { criterionId: string; mark: 0 | 1 | 2 | 3 }[];
  points: number | null;
  max: number | null;
}

/** What only a live answer has — a `read_aloud` monologue or dialogue (plan 104). */
export interface AdvisorySpeech {
  points: number;
  max: number;
  criteria: { id: string; name: string; weight: 1 | 2; marked: boolean }[];
  prompts: AdvisorySpeechPrompt[];
}

export interface AdvisoryReview {
  status: AdvisoryStatus;
  /** Only on `ready`. */
  suggestedRating: SelfRating | null;
  /** The model's summary to the learner; only on `ready`. */
  comment: string | null;
  /** Empty unless `ready`. */
  remarks: AdvisoryRemark[];
  /** An essay's marks per criterion; null unless `ready` and the work has a rubric. */
  marks: AiReviewMark[] | null;
  /** A live answer only; null on a text work and unless `ready`. */
  speech: AdvisorySpeech | null;
  /** Speech tasks the model marked, on a live answer or a text work. */
  speechMarks: AdvisorySpeechMark[];
  /** `unavailable` because the month's reviews are spent: when they come back. */
  availableAt: string | null;
}

/** What the result card needs from one attempt — nothing else of the record is kept. */
export interface AttemptKey {
  status: string | null;
  templateCode: string | null;
  key: LearnerKey | null;
  selfRating: SelfRating | null;
  /** Null when no model was asked to read this work (and from engines before 1.8-91). */
  advisory: AdvisoryReview | null;
  /**
   * Rubric criterion id → name for an essay's marks: the attempt's frozen rubric, else the
   * author's rubric from the key — the engine does not send `rubricSnapshot` on work nobody
   * reviews.
   */
  criteria: Map<string, string>;
}

const ATTEMPT_PATH = (exerciseId: string, attemptId: string) =>
  `/api/v1/exercises/${exerciseId}/attempts/${attemptId}`;

/**
 * The key and the rating of one handed-in attempt; null for work that lives on the phone alone.
 * Throws when the server cannot be read — the card then draws nothing.
 */
export async function getAttemptKey(exerciseId: string, attemptId: string): Promise<AttemptKey | null> {
  if (isLocalAttempt(attemptId)) return null;
  const raw = await apiClient.get<unknown>(ATTEMPT_PATH(exerciseId, attemptId));
  return readAttemptKey(raw);
}

export function readAttemptKey(raw: unknown): AttemptKey {
  const row = isRecord(raw) ? raw : {};
  const key = readLearnerKey(row.key);
  let criteria = criterionNames(row.rubricSnapshot);
  if (criteria.size === 0 && key !== null && 'rubric' in key && key.rubric !== null) {
    criteria = new Map(key.rubric.map(c => [c.id, c.name]));
  }
  return {
    status: typeof row.status === 'string' ? row.status : null,
    templateCode: typeof row.templateCode === 'string' ? row.templateCode : null,
    key,
    selfRating: readSelfRating(row.selfRating),
    advisory: readAdvisory(row.advisory),
    criteria,
  };
}

const ADVISORY_STATUSES: readonly AdvisoryStatus[] = ['pending', 'ready', 'unavailable'];

/**
 * The engine's `advisory` on one attempt, or null when none was asked for or its shape is
 * unknown. Copied field by field; outside `ready` nothing suggests, whatever came with it.
 */
export function readAdvisory(raw: unknown): AdvisoryReview | null {
  if (!isRecord(raw)) return null;
  const status = raw.status as AdvisoryStatus;
  if (!ADVISORY_STATUSES.includes(status)) return null;
  if (status !== 'ready') {
    return {
      status,
      suggestedRating: null,
      comment: null,
      remarks: [],
      marks: null,
      speech: null,
      speechMarks: [],
      availableAt: nonEmpty(raw.availableAt),
    };
  }
  // The index is the row's place in the engine's list, kept past rows this screen cannot read.
  const remarks = indexed<AdvisoryRemark>(raw.remarks, (r, index) =>
    typeof r.itemId === 'string' && typeof r.comment === 'string'
      ? {
          index,
          disputed: r.disputed === true,
          itemId: r.itemId,
          sentenceIndex: typeof r.sentenceIndex === 'number' ? r.sentenceIndex : 0,
          aspect: typeof r.aspect === 'string' ? r.aspect : '',
          fragment: nonEmpty(r.fragment),
          comment: r.comment,
          suggestion: nonEmpty(r.suggestion),
        }
      : null,
  );
  const marks = Array.isArray(raw.marks)
    ? arrayOf<AiReviewMark>(raw.marks, m =>
        typeof m.criterionId === 'string' && (m.mark === 0 || m.mark === 1 || m.mark === 2 || m.mark === 3)
          ? { criterionId: m.criterionId, mark: m.mark, reason: typeof m.reason === 'string' ? m.reason : '' }
          : null,
      )
    : null;
  return {
    status,
    suggestedRating: readSelfRating(raw.suggestedRating),
    comment: nonEmpty(raw.comment),
    remarks,
    marks,
    speech: readSpeech(raw.speech),
    speechMarks: indexed<AdvisorySpeechMark>(raw.speechMarks, (m, index) =>
      typeof m.taskKey === 'string' && (m.result === 'yes' || m.result === 'partly' || m.result === 'no')
        ? {
            index,
            itemKey: nonEmpty(m.itemKey),
            taskKey: m.taskKey,
            result: m.result,
            reason: typeof m.reason === 'string' ? m.reason : '',
            disputed: m.disputed === true,
          }
        : null,
    ),
    availableAt: null,
  };
}

function readSpeech(raw: unknown): AdvisorySpeech | null {
  if (!isRecord(raw) || typeof raw.points !== 'number' || typeof raw.max !== 'number') return null;
  const prompts = arrayOf<AdvisorySpeechPrompt>(raw.prompts, p =>
    typeof p.itemId === 'string' && (p.status === 'reviewed' || p.status === 'unclear')
      ? {
          itemId: p.itemId,
          status: p.status,
          words: arrayOf(p.words, w =>
            typeof w.text === 'string' ? { text: w.text, agreed: w.agreed === true } : null,
          ),
          marks: arrayOf(p.marks, m =>
            typeof m.criterionId === 'string' && (m.mark === 0 || m.mark === 1 || m.mark === 2 || m.mark === 3)
              ? { criterionId: m.criterionId, mark: m.mark as 0 | 1 | 2 | 3 }
              : null,
          ),
          points: typeof p.points === 'number' ? p.points : null,
          max: typeof p.max === 'number' ? p.max : null,
        }
      : null,
  );
  if (prompts.length === 0) return null;
  return {
    points: raw.points,
    max: raw.max,
    criteria: arrayOf(raw.criteria, c =>
      typeof c.id === 'string' && typeof c.name === 'string'
        ? { id: c.id, name: c.name, weight: c.weight === 2 ? (2 as const) : (1 as const), marked: c.marked === true }
        : null,
    ),
    prompts,
  };
}

function indexed<T>(raw: unknown, read: (row: Record<string, unknown>, index: number) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row: unknown, index) => {
    const value = isRecord(row) ? read(row, index) : null;
    return value === null ? [] : [value];
  });
}

/** Which row of the review the learner disagrees with. */
export type DisputeRow = 'remarks' | 'speech-marks';

export type DisputeOutcome =
  | { ok: true; advisory: AdvisoryReview }
  /** `rated` — the rules of the remarks left with the rating. */
  | { ok: false; reason: 'rated' | 'failed' };

/** Withdraw a remark, or disagree with a speech task's mark (plan 104). Answers the review as it now stands. */
export async function sendDispute(
  exerciseId: string,
  attemptId: string,
  row: DisputeRow,
  index: number,
  disputed: boolean,
): Promise<DisputeOutcome> {
  try {
    const answer = await apiClient.put<unknown>(`${ATTEMPT_PATH(exerciseId, attemptId)}/advisory/${row}/${index}`, {
      disputed,
    });
    const advisory = readAdvisory(answer);
    return advisory === null ? { ok: false, reason: 'failed' } : { ok: true, advisory };
  } catch (e) {
    return { ok: false, reason: e instanceof ApiError && e.status === 409 ? 'rated' : 'failed' };
  }
}

export type SelfRateOutcome =
  | { ok: true; rating: SelfRating }
  /** Not this learner's to rate any more (another device, or a verdict is coming after all). */
  | { ok: false; reason: 'closed' }
  | { ok: false; reason: 'failed' };

/**
 * Send the learner's rating. `ALREADY_RATED` is the rating another device gave — taken as the
 * answer rather than shown as an error.
 */
export async function sendSelfRating(
  exerciseId: string,
  attemptId: string,
  rating: SelfRating,
): Promise<SelfRateOutcome> {
  try {
    const answer = await apiClient.post<unknown>(`${ATTEMPT_PATH(exerciseId, attemptId)}/self-rating`, { rating });
    return { ok: true, rating: readSelfRating(isRecord(answer) ? answer.rating : null) ?? rating };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      const body = isRecord(e.body) ? e.body : {};
      if (e.code === 'ALREADY_RATED') {
        const given = readSelfRating(body.rating);
        if (given !== null) return { ok: true, rating: given };
      }
      return { ok: false, reason: 'closed' };
    }
    return { ok: false, reason: 'failed' };
  }
}

/** The engine's `key` as the phone can draw it, or null. Rows that do not read are dropped one by one. */
export function readLearnerKey(raw: unknown): LearnerKey | null {
  if (!isRecord(raw) || typeof raw.templateCode !== 'string') return null;
  const code = raw.templateCode;

  if (code === 'writing_task') {
    const model = nonEmpty(raw.model);
    const rubric = readRubric(raw.rubric);
    const points = arrayOf(raw.points, p =>
      typeof p.id === 'string' && typeof p.text === 'string'
        ? { id: p.id, text: p.text, required: p.required === true }
        : null,
    );
    if (model === null && (rubric === null || rubric.length === 0)) return null;
    return { templateCode: 'writing_task', model, points, rubric };
  }

  if (code === 'error_correction') {
    const items = arrayOf(raw.items, item =>
      typeof item.id === 'string' && typeof item.wrong === 'string' && typeof item.corrected === 'string'
        ? {
            id: item.id,
            wrong: item.wrong,
            corrected: item.corrected,
            alternatives: strings(item.alternatives),
            fixes: arrayOf(item.fixes, f =>
              typeof f.wrong === 'string' && typeof f.fix === 'string'
                ? {
                    wrong: f.wrong,
                    fix: f.fix,
                    type: typeof f.type === 'string' ? f.type : '',
                    note: typeof f.note === 'string' ? f.note : '',
                  }
                : null,
            ),
          }
        : null,
    );
    return items.length === 0 ? null : { templateCode: 'error_correction', items };
  }

  if (code.startsWith('translate_')) {
    const items = arrayOf(raw.items, item =>
      typeof item.id === 'string' && typeof item.source === 'string' && typeof item.target === 'string'
        ? {
            id: item.id,
            source: item.source,
            target: item.target,
            alternatives: strings(item.alternatives),
            why: nonEmpty(item.why),
          }
        : null,
    );
    return items.length === 0 ? null : { templateCode: code, items };
  }

  if (code === 'read_aloud') {
    const mode: ReadAloudKey['mode'] = raw.mode === 'monologue' || raw.mode === 'dialogue' ? raw.mode : 'read';
    const prompts = arrayOf(raw.prompts, p => {
      if (typeof p.id !== 'string') return null;
      const out: ReadAloudKey['prompts'][number] = { id: p.id, label: typeof p.label === 'string' ? p.label : '' };
      const text = nonEmpty(p.text);
      const model = nonEmpty(p.model);
      if (text !== null) out.text = text;
      if (model !== null) out.model = model;
      return out;
    });
    const rubric = readRubric(raw.rubric);
    const anyModel = prompts.some(p => p.text !== undefined || p.model !== undefined);
    if (!anyModel && (rubric === null || rubric.length === 0)) return null;
    return { templateCode: 'read_aloud', mode, prompts, rubric };
  }

  if (code === 'short_answer') {
    const questions = arrayOf(raw.questions, q =>
      typeof q.id === 'string' && typeof q.model === 'string' && q.model.trim() !== ''
        ? {
            id: q.id,
            prompt: typeof q.prompt === 'string' ? q.prompt : '',
            model: q.model,
            why: typeof q.why === 'string' ? q.why : '',
          }
        : null,
    );
    return questions.length === 0 ? null : { templateCode: 'short_answer', questions };
  }

  return null;
}

export function readSelfRating(raw: unknown): SelfRating | null {
  return typeof raw === 'string' && (SELF_RATINGS as readonly string[]).includes(raw) ? (raw as SelfRating) : null;
}

function readRubric(raw: unknown): LearnerKeyCriterion[] | null {
  if (!Array.isArray(raw)) return null;
  return arrayOf(raw, c => {
    if (typeof c.id !== 'string' || typeof c.name !== 'string') return null;
    const levels = strings(c.levels);
    if (levels.length !== 4) return null;
    return {
      id: c.id,
      name: c.name,
      desc: typeof c.desc === 'string' ? c.desc : '',
      weight: c.weight === 2 ? 2 : 1,
      levels: levels as [string, string, string, string],
    };
  });
}

function arrayOf<T>(raw: unknown, read: (row: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const value = read(row);
    if (value !== null) out.push(value);
  }
  return out;
}

function strings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : [];
}

function nonEmpty(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() !== '' ? raw : null;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}
