import { apiClient } from './client';
import type { ProgressRecord, UpsertProgressRequest } from './types';

const PROGRESS_PATH = '/api/v1/progress';

/**
 * `POST /progress` (learning-service). `contentType` must be one of
 * learning-service's uppercase wire values (`LESSON`, `VOCABULARY_LIST`,
 * `GRAMMAR_RULE`, `EXERCISE`, `CONTAINER` — see `content-ref.ts`'s
 * `VALID_CONTENT_TYPES`), and `contentId` is the content-service id (e.g.
 * the lesson id, not a variant id). Confirmed against
 * upsert-progress.request.ts + how the web reader's "Next" action posts
 * lesson completion (reader-shell.tsx `handleNext`).
 *
 * Never for an `EXERCISE` (plan 76, 2.6): the engine writes an exercise's progress from
 * its attempts, and the server answers such a request without changing anything.
 */
export async function upsertProgress(
  request: UpsertProgressRequest,
): Promise<ProgressRecord> {
  return apiClient.post<ProgressRecord>(PROGRESS_PATH, request);
}

/**
 * Mirrors the web reader's `handleNext`: time spent is measured from when
 * the item was opened, `score` is omitted for lessons (no scoring concept
 * for plain reading), and `completed` is always true — this is only called
 * from an explicit "mark as read" action, never fired automatically.
 */
export function buildLessonCompletionRequest(
  lessonId: string,
  startedAtMs: number,
  nowMs: number = Date.now(),
): UpsertProgressRequest {
  return buildStepCompletionRequest('LESSON', lessonId, startedAtMs, nowMs);
}

/** The materials that are done by being gone through; an exercise's progress is the engine's. */
export type ReadableContentType = 'LESSON' | 'VOCABULARY_LIST' | 'GRAMMAR_RULE';

/** A text, a word list or a rule the learner moved on from — the web reader's «Next» posts the same. */
export function buildStepCompletionRequest(
  contentType: ReadableContentType,
  contentId: string,
  startedAtMs: number,
  nowMs: number = Date.now(),
): UpsertProgressRequest {
  return {
    contentType,
    contentId,
    timeSpentSeconds: Math.max(0, Math.round((nowMs - startedAtMs) / 1000)),
    completed: true,
  };
}
