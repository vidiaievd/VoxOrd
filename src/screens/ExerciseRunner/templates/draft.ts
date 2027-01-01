import type { OpenAttempt } from '../../../api/exercises';
import type { ExerciseDisplay } from '../../../api/types';
import { readWritingTaskContent } from './writingTask';

/**
 * Unfinished free-form work kept on the attempt (platform plan 91, finding 1.8-84).
 *
 * A written answer lived only in the body's state: the attempt was opened at hand-in, so a phone
 * that unloaded the app in the background (a call, the camera, low memory) took up to a quarter
 * of an hour of text with it. The work now goes to the engine's `PUT …/draft` after the typing
 * stops, and an exercise opens on the draft of its attempt in progress.
 *
 * The shapes are the web's, so a draft begun on one device opens on the other:
 * - `writing_task` — `{ text, ticked, elapsedSeconds }` (web `writing-task-solver`, `readSubmitted`);
 * - `short_answer` — `{ answers: [{ questionId, text }] }`, the open question only: the questions
 *   handed in are on the attempt already (`answeredQuestions`), and this is the shape the
 *   engine's «Check» reads a set's draft in.
 */

/** The templates whose body keeps a draft on the attempt. */
export const DRAFT_TEMPLATES: ReadonlySet<string> = new Set(['writing_task', 'short_answer']);

/**
 * The templates whose body keeps its work on the phone instead (`localDraft.ts`, platform plan
 * 903): words put into gaps, corrections made in sentences.
 */
export const KEPT_ON_PHONE: ReadonlySet<string> = new Set(['word_bank_gap_fill', 'error_correction']);

/** How long the typing has to stop before the draft is sent — the web's quiet spell is 2 s too. */
export const DRAFT_QUIET_MS = 2000;

export interface WritingDraft {
  text: string;
  ticked: string[];
}

/** A `writing_task` draft to send. `elapsedSeconds` is the web's; the phone's clock restarts. */
export function writingDraft(
  text: string,
  ticked: readonly string[],
  elapsedSeconds: number,
): { text: string; ticked: string[]; elapsedSeconds: number } | null {
  if (text.trim() === '' && ticked.length === 0) return null;
  return { text, ticked: [...ticked], elapsedSeconds: Math.max(0, Math.round(elapsedSeconds)) };
}

/**
 * A stored `writing_task` draft as the body can use it, or `null`.
 *
 * Read rather than trusted, as the web reads it: the column holds whatever a client put there,
 * and a shape that is not this one costs the restore, not the screen. An empty text with no
 * ticks is nothing to restore.
 */
export function readWritingDraft(raw: unknown): WritingDraft | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { text, ticked } = raw as { text?: unknown; ticked?: unknown };
  if (typeof text !== 'string') return null;
  const points = Array.isArray(ticked)
    ? ticked.filter((id): id is string => typeof id === 'string')
    : [];
  if (text.trim() === '' && points.length === 0) return null;
  return { text, ticked: points };
}

/** A `short_answer` draft: the text typed into the open question. Nothing typed — nothing to keep. */
export function shortAnswerDraft(
  questionId: string,
  text: string,
): { answers: Array<{ questionId: string; text: string }> } | null {
  if (text.trim() === '') return null;
  return { answers: [{ questionId, text }] };
}

/** The open question's draft of a `short_answer` set, or `null`. */
export function readShortAnswerDraft(raw: unknown): { questionId: string; text: string } | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const answers = (raw as { answers?: unknown }).answers;
  if (!Array.isArray(answers)) return null;
  for (const answer of answers) {
    if (typeof answer !== 'object' || answer === null) continue;
    const { questionId, text } = answer as { questionId?: unknown; text?: unknown };
    if (typeof questionId === 'string' && typeof text === 'string' && text.trim() !== '') {
      return { questionId, text };
    }
  }
  return null;
}

/**
 * Whether the attempt in progress holds work this template picks up — and so the exercise opens
 * on it rather than on the hand-in before it.
 *
 * The engine keeps one attempt open per exercise, so one in progress is always newer than any
 * hand-in. An empty one says nothing (the web opens an attempt on every visit) and the hand-in
 * is shown, as before. A `short_answer` set also resumes on questions already handed in.
 */
export function resumesWork(templateCode: string, open: OpenAttempt | null): boolean {
  if (open === null) return false;
  if (templateCode === 'writing_task') return readWritingDraft(open.draftAnswer) !== null;
  if (templateCode === 'short_answer') {
    return open.answeredQuestions.length > 0 || readShortAnswerDraft(open.draftAnswer) !== null;
  }
  return false;
}

/**
 * Whether the work on screen is kept as a draft while it is typed — what leaving the runner
 * mid-way may promise. `writing_task` only when the author left `autosave` on (the web's switch).
 */
export function keepsDraft(display: ExerciseDisplay | null): boolean {
  if (display !== null && KEPT_ON_PHONE.has(display.templateCode)) return true;
  if (display === null || !DRAFT_TEMPLATES.has(display.templateCode)) return false;
  if (display.templateCode === 'writing_task') {
    return readWritingTaskContent(display.content)?.settings.autosave ?? false;
  }
  return true;
}
