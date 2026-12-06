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

export interface AdvisoryReview {
  status: AdvisoryStatus;
  /** Only on `ready`. */
  suggestedRating: SelfRating | null;
  /** The model's summary to the learner; only on `ready`. */
  comment: string | null;
  /** Empty unless `ready`. */
  remarks: AiReviewRemark[];
  /** An essay's marks per criterion; null unless `ready` and the work has a rubric. */
  marks: AiReviewMark[] | null;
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
    return { status, suggestedRating: null, comment: null, remarks: [], marks: null };
  }
  const remarks = arrayOf<AiReviewRemark>(raw.remarks, r =>
    typeof r.itemId === 'string' && typeof r.comment === 'string'
      ? {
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
  };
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
