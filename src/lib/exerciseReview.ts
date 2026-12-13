import type { SrsContentType } from '../api/srs';

/**
 * «Exercises to review» (platform plan 91, 1.8-75, OQ-137 (a)) — pure logic, no I/O.
 *
 * The review queue holds exercise cards (`EXERCISE`) and gap cards (`EXERCISE_GAP`,
 * `<exerciseId>#<gapKey>`) beside words. A word is drilled in the session; an exercise is
 * reviewed by doing it again in the runner, so its cards fold into one row per exercise, and
 * the attempt rates them all on the server.
 */

/** What the fold reads of a card — the server's due card and the phone's copy row alike. */
export interface DueCardLike {
  contentType: SrsContentType;
  contentId: string;
  /** ISO or epoch ms. */
  dueAt: string | number;
}

export interface DueExercise {
  exerciseId: string;
  /** Its cards due now: the exercise's own and its gaps'. */
  cards: number;
  /** The earliest of their due times, epoch ms. */
  dueAt: number;
}

/** Where an exercise opens — the engine's `attempts/placements`, or the runner's own verdict. */
export interface ExercisePlacement {
  exerciseId: string;
  courseId: string;
  /** Null when the exercise is in no unit any more: it cannot be opened. */
  unitId: string | null;
  /** Tells two untitled exercises of one type apart; absent from a place kept before it. */
  unitTitle?: string | null;
  /** The author's own title; null = untitled, named by `templateCode` (1.8-76). */
  title: string | null;
  templateCode: string;
  /** The runner's latest verdict on it on this phone, epoch ms (1.8-77). */
  doneAt?: number;
}

export interface DueExerciseRow extends DueExercise {
  courseId: string;
  unitId: string;
  unitTitle: string | null;
  title: string | null;
  templateCode: string;
}

export interface DueExercises {
  /** Rows that open now, earliest due first. */
  rows: DueExerciseRow[];
  /** Due exercises that do not open now — not on the phone, with no connection. */
  waiting: number;
}

function exerciseOf(card: DueCardLike): string | null {
  if (card.contentType === 'EXERCISE') return card.contentId;
  if (card.contentType === 'EXERCISE_GAP') return card.contentId.split('#')[0] || null;
  return null;
}

function toMs(at: string | number): number {
  return typeof at === 'number' ? at : Date.parse(at);
}

/** One row per exercise among the due cards, earliest due first; words are left out. */
export function foldDueExercises(cards: readonly DueCardLike[]): DueExercise[] {
  const byExercise = new Map<string, DueExercise>();
  for (const card of cards) {
    const exerciseId = exerciseOf(card);
    if (!exerciseId) continue;
    const dueAt = toMs(card.dueAt);
    const seen = byExercise.get(exerciseId);
    if (seen) {
      seen.cards += 1;
      seen.dueAt = Math.min(seen.dueAt, dueAt);
    } else {
      byExercise.set(exerciseId, { exerciseId, cards: 1, dueAt });
    }
  }
  return [...byExercise.values()].sort((a, b) => a.dueAt - b.dueAt);
}

export interface RowRules {
  placements: ReadonlyMap<string, ExercisePlacement>;
  /** The server could not be reached. */
  offline: boolean;
  /** Exercises whose display and key are on the phone — what the runner opens offline. */
  onPhone: ReadonlySet<string>;
  /**
   * The runner's latest verdict per exercise, epoch ms — an exercise done after its cards
   * came due is reviewed, even before the server has the attempt and moves the cards.
   */
  doneAt: ReadonlyMap<string, number>;
}

/**
 * The rows the learner can open now. An exercise done since it came due leaves the list. One
 * with no known place opens nowhere: online the engine has said where every exercise the
 * learner worked on sits, so it is left out; offline it may simply not be known yet, and it
 * waits for the connection like one that is not on the phone.
 */
export function dueExerciseRows(due: readonly DueExercise[], rules: RowRules): DueExercises {
  const rows: DueExerciseRow[] = [];
  let waiting = 0;
  for (const item of due) {
    const done = rules.doneAt.get(item.exerciseId);
    if (done !== undefined && done >= item.dueAt) continue;
    const placement = rules.placements.get(item.exerciseId);
    if (!placement) {
      if (rules.offline) waiting += 1;
      continue;
    }
    if (placement.unitId === null) continue;
    if (rules.offline && !rules.onPhone.has(item.exerciseId)) {
      waiting += 1;
      continue;
    }
    rows.push({
      ...item,
      courseId: placement.courseId,
      unitId: placement.unitId,
      unitTitle: placement.unitTitle ?? null,
      title: placement.title,
      templateCode: placement.templateCode,
    });
  }
  return { rows, waiting };
}
