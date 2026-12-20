import type { ExerciseDisplay } from '../../api/types';
import type { AttemptRow, SubmitAttemptResponse } from '../../api/exercises';
import { handedInVerdictOf, rewriteUnread } from './templates/handedIn';

/**
 * Pure state machine driving the exercise runner. All side effects (fetching
 * display, starting/submitting attempts, timers) live in the hook that wraps
 * this reducer; everything here is deterministic and unit-tested.
 *
 * Phases:
 *   loading   → fetching the current exercise's display content (and, for work a reader
 *               reads, the hand-in it may reopen on)
 *   answering → body shown, awaiting an answer + Check
 *   checking  → start+submit attempt round-trip in flight
 *   feedback  → server verdict shown, awaiting Continue
 *   loadError → display fetch failed (retriable, per item)
 *   complete  → the whole set is finished
 *
 * Answers are graded SERVER-SIDE (see src/api/exercises.ts). This machine
 * never inspects `answer` — it only carries it from the body to the submit
 * call. The mobile app holds no answer-checking logic for platform exercises.
 *
 * Two templates hand the attempt in without passing through 'checking':
 * `multiple_choice_group` and `sort_into_buckets` are checked and re-checked as
 * a whole block on the same attempt, so their body owns that cycle and reports
 * only the check that closed the block, through BODY_SUBMITTED (plan 54 §8 Q6,
 * plan 66 §3.1). Everything after that — the verdict, Continue, the results
 * summary — is the ordinary path.
 */
export type RunnerPhase =
  | 'loading'
  | 'answering'
  | 'checking'
  | 'feedback'
  | 'loadError'
  | 'complete';

/**
 * Leaving the set asks first only while an answer is on screen and not handed in yet
 * (`answering`, or being checked). On an item's verdict (`feedback`) everything shown has
 * reached the engine and the items ahead are not started: asking «your unsent answer will be
 * lost» there warned of nothing — on a reopened hand-in too (platform plan 91, 1.4.8).
 */
export function asksBeforeLeaving(phase: RunnerPhase): boolean {
  return phase === 'answering' || phase === 'checking';
}

/** One item's outcome, recorded on CHECK_SUCCESS and kept for the set's results summary. */
export interface ItemResult {
  exerciseId: string;
  verdict: SubmitAttemptResponse;
  timeSpentSeconds: number;
  /**
   * Handed in on an earlier visit and only shown again here: its verdict is not news, so it is
   * not recorded anywhere a fresh one would be («Exercises with mistakes»).
   */
  reopened?: boolean;
}

export interface RunnerState {
  /** The set of exercise (content) ids this runner walks through. */
  exerciseIds: string[];
  /** 0-based index of the current exercise within the set. */
  idx: number;
  phase: RunnerPhase;
  display: ExerciseDisplay | null;
  /** Opaque, template-specific answer produced by the body component. */
  answer: unknown;
  canSubmit: boolean;
  verdict: SubmitAttemptResponse | null;
  /** Non-fatal: submit failed; the machine stays in 'answering'. */
  submitError: string | null;
  /** Fatal for the current item: display fetch failed. */
  loadError: string | null;
  /** Every item's verdict so far, in order — survives the per-item reset, used to post progress and show the set's results summary once 'complete'. */
  results: ItemResult[];
  /**
   * Items passed by without opening because the phone could not work them offline (platform
   * plan 91, 1.8-170) — in set order. Survives the per-item reset like `results`; a set that ends
   * with none answered and some skipped closes on «needs the network», not on its results.
   */
  skipped: string[];
  /**
   * Bumped on RETRY_ITEM (reset to 0 on every fresh item). Only used as part
   * of the body component's remount key — `display.id` alone doesn't change
   * on a same-item retry, so a body's local input state (e.g. MatchPairsBody's
   * `links`) wouldn't otherwise reset.
   */
  attemptSeq: number;
  /**
   * The hand-in this item was reopened on (OQ-S3 s19): the work a reader has or had, shown
   * with its verdict instead of a fresh attempt. `null` for an item being answered here.
   */
  handedIn: AttemptRow | null;
  /** The reopened hand-in is the phone's own copy (read offline), not the server's row. */
  handedInOnPhone: boolean;
  /** That copy has been sent already; the phone does not know its review (1.4.8). */
  handedInSent: boolean;
  /**
   * The draft of the attempt in progress this item opened on (platform plan 91, 1.8-84) — the
   * body starts from it. `null`: a fresh answer.
   */
  resumedDraft: unknown;
}

export type RunnerAction =
  /** Begin (or retry) loading the current item's display. */
  | { type: 'LOAD_START' }
  /**
   * `handedIn`: the item was already handed in to a reader on an earlier visit — it opens on
   * that work and its verdict ('feedback'), not on a fresh attempt.
   */
  | {
      type: 'LOAD_SUCCESS';
      display: ExerciseDisplay;
      handedIn?: AttemptRow | null;
      handedInOnPhone?: boolean;
      handedInSent?: boolean;
      /** The item opens on the work of its attempt in progress, this draft first. */
      resumedDraft?: unknown;
    }
  | { type: 'LOAD_FAILURE'; message: string }
  | { type: 'ANSWER_CHANGE'; answer: unknown; canSubmit: boolean }
  | { type: 'CHECK_START' }
  | { type: 'CHECK_SUCCESS'; verdict: SubmitAttemptResponse; timeSpentSeconds: number }
  | { type: 'CHECK_FAILURE'; message: string }
  /**
   * A body handed the attempt in by itself and it came back closed.
   *
   * `multiple_choice_group` and `sort_into_buckets` (plan 66) only, and it exists because
   * for those templates the round-by-round check and the closing submit are the same
   * call: the block is checked, and if the engine leaves it open the body offers a retry
   * and checks again — all of it while this machine is still in 'answering'. There is no
   * footer Check left to close the item with, so the check that closes the block reports
   * itself here instead (plan 54 §8 Q6, variant D).
   *
   * Deliberately not folded into CHECK_SUCCESS: that path is guarded on 'checking', the
   * phase the footer's Check puts us in, and relaxing it would let a lost round-trip
   * record a result for a template that never entered it.
   */
  | { type: 'BODY_SUBMITTED'; verdict: SubmitAttemptResponse; timeSpentSeconds: number }
  | { type: 'ADVANCE' }
  /** Offline: the item about to load cannot be worked on the phone — pass it by unopened. */
  | { type: 'SKIP' }
  | { type: 'RETRY_ITEM' };

/** Fields reset every time we (re)enter a fresh item in the 'loading' phase. Excludes `results`, which accumulates across the whole set. */
function freshItemFields(): Omit<RunnerState, 'exerciseIds' | 'idx' | 'phase' | 'results' | 'skipped'> {
  return {
    display: null,
    answer: null,
    canSubmit: false,
    verdict: null,
    submitError: null,
    loadError: null,
    attemptSeq: 0,
    handedIn: null,
    handedInOnPhone: false,
    handedInSent: false,
    resumedDraft: null,
  };
}

export function initRunnerState(exerciseIds: string[], startIndex = 0): RunnerState {
  const clampedStart =
    exerciseIds.length === 0 ? 0 : Math.min(Math.max(0, startIndex), exerciseIds.length - 1);
  return {
    exerciseIds,
    idx: clampedStart,
    // An empty set is immediately complete; otherwise load the first item.
    phase: exerciseIds.length === 0 ? 'complete' : 'loading',
    results: [],
    skipped: [],
    ...freshItemFields(),
  };
}

export function currentExerciseId(state: RunnerState): string | undefined {
  return state.exerciseIds[state.idx];
}

export function isLastExercise(state: RunnerState): boolean {
  return state.idx >= state.exerciseIds.length - 1;
}

export function runnerReducer(state: RunnerState, action: RunnerAction): RunnerState {
  switch (action.type) {
    case 'LOAD_START':
      // Valid as an entry (loading) or as a retry after a load error. Ignored
      // mid-flight so it can't clobber an answered/feedback item.
      if (state.phase !== 'loading' && state.phase !== 'loadError') return state;
      return { ...state, phase: 'loading', ...freshItemFields() };

    case 'LOAD_SUCCESS': {
      if (state.phase !== 'loading') return state;
      const handedIn = action.handedIn ?? null;
      if (handedIn === null) {
        return {
          ...state,
          phase: 'answering',
          display: action.display,
          loadError: null,
          resumedDraft: action.resumedDraft ?? null,
        };
      }
      // Reopened on the hand-in: the item is closed as it was, and the set's results hold it
      // as it stands — still waiting is not passed (OQ-110).
      const onPhone = action.handedInOnPhone === true;
      const sent = onPhone && action.handedInSent === true;
      const verdict = handedInVerdictOf(handedIn, onPhone, sent);
      const exerciseId = currentExerciseId(state);
      const results: ItemResult[] = exerciseId
        ? [...state.results, { exerciseId, verdict, timeSpentSeconds: 0, reopened: true }]
        : state.results;
      return {
        ...state,
        phase: 'feedback',
        display: action.display,
        loadError: null,
        verdict,
        results,
        handedIn,
        handedInOnPhone: onPhone,
        handedInSent: sent,
      };
    }

    case 'LOAD_FAILURE':
      if (state.phase !== 'loading') return state;
      return { ...state, phase: 'loadError', loadError: action.message };

    case 'ANSWER_CHANGE':
      // Answers only change while answering; editing clears a stale submit error.
      if (state.phase !== 'answering') return state;
      return {
        ...state,
        answer: action.answer,
        canSubmit: action.canSubmit,
        submitError: null,
      };

    case 'CHECK_START':
      // Guard the single-shot submit: only from a submittable 'answering' state.
      if (state.phase !== 'answering' || !state.canSubmit) return state;
      return { ...state, phase: 'checking', submitError: null };

    case 'CHECK_SUCCESS': {
      if (state.phase !== 'checking') return state;
      const exerciseId = currentExerciseId(state);
      const result: ItemResult[] = exerciseId
        ? [
            ...state.results,
            { exerciseId, verdict: action.verdict, timeSpentSeconds: action.timeSpentSeconds },
          ]
        : state.results;
      return { ...state, phase: 'feedback', verdict: action.verdict, results: result };
    }

    case 'CHECK_FAILURE':
      // Keep the answer so the user can just retry the Check.
      if (state.phase !== 'checking') return state;
      return { ...state, phase: 'answering', submitError: action.message };

    case 'BODY_SUBMITTED': {
      // From 'answering' alone: a body that runs its own checks never leaves it, and a
      // second report for the same item would record the result twice.
      if (state.phase !== 'answering') return state;
      const exerciseId = currentExerciseId(state);
      const results: ItemResult[] = exerciseId
        ? [
            ...state.results,
            { exerciseId, verdict: action.verdict, timeSpentSeconds: action.timeSpentSeconds },
          ]
        : state.results;
      return { ...state, phase: 'feedback', verdict: action.verdict, results, submitError: null };
    }

    case 'ADVANCE': {
      // Only advance from feedback. Last item → complete; else load the next.
      if (state.phase !== 'feedback') return state;
      if (isLastExercise(state)) {
        return { ...state, phase: 'complete', ...freshItemFields() };
      }
      return { ...state, idx: state.idx + 1, phase: 'loading', ...freshItemFields() };
    }

    case 'SKIP': {
      // Only before the item opened: one on screen is left to its own Check.
      if (state.phase !== 'loading') return state;
      const exerciseId = currentExerciseId(state);
      const skipped = exerciseId ? [...state.skipped, exerciseId] : state.skipped;
      if (isLastExercise(state)) {
        return { ...state, phase: 'complete', skipped, ...freshItemFields() };
      }
      return { ...state, idx: state.idx + 1, phase: 'loading', skipped, ...freshItemFields() };
    }

    case 'RETRY_ITEM': {
      // Only from a genuinely wrong, graded verdict — not correct, and not a
      // requiresReview item (translate_*/writing_task have no right/wrong to retry).
      if (state.phase !== 'feedback' || !state.verdict) return state;
      // «Again» under a reopened hand-in is a new attempt at the work, whatever its verdict —
      // the shell offers it only where the template allows one (`againAllowed`).
      const reopened = state.handedIn !== null;
      // A writing_task nobody reads may be written anew at once (`rewriteUnread`).
      const rewrite = rewriteUnread(state.display?.templateCode ?? '', state.verdict);
      if (!reopened && !rewrite && (state.verdict.correct || state.verdict.requiresReview)) return state;
      // Drop this item's just-recorded wrong result — the retry's outcome
      // replaces it (only the latest attempt counts toward progress).
      const exerciseId = currentExerciseId(state);
      const results = exerciseId
        ? state.results.filter((r) => r.exerciseId !== exerciseId)
        : state.results;
      return {
        ...state,
        phase: 'answering',
        answer: null,
        canSubmit: false,
        verdict: null,
        submitError: null,
        results,
        attemptSeq: state.attemptSeq + 1,
        handedIn: null,
        handedInOnPhone: false,
        handedInSent: false,
        // A retry is a new attempt: the draft was the last one's.
        resumedDraft: null,
      };
    }

    default:
      return state;
  }
}
