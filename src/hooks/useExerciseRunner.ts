import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  answerQuestion as answerQuestionRequest,
  checkRow as checkRowRequest,
  findOpenAttempt,
  isLocalAttempt,
  recentAttempts,
  saveDraft as saveDraftRequest,
  startOrJoinAttempt,
  submitAttempt,
  type AnswerQuestionAnswer,
  type AnswerQuestionResponse,
  type AttemptRow,
  type CheckRowResponse,
  type SubmitAttemptResponse,
} from '../api/exercises';
import {
  HANDED_IN_LOOKBACK,
  HANDED_IN_TEMPLATES,
  handedInAttempt,
} from '../screens/ExerciseRunner/templates/handedIn';
import { DRAFT_TEMPLATES, KEPT_ON_PHONE, resumesWork } from '../screens/ExerciseRunner/templates/draft';
import { draftIsNewer, readLocalDraft } from '../screens/ExerciseRunner/localDraft';
import { exerciseOutboxStore } from '../store/exerciseOutboxStore';
import type { ExerciseDisplay } from '../api/types';
import {
  readCachedAny,
  setMemoryCache,
  writeCacheSnapshot,
} from '../lib/swrCache';
import {
  currentExerciseId,
  initRunnerState,
  isLastExercise,
  runnerReducer,
  type RunnerState,
} from '../screens/ExerciseRunner/runnerMachine';
import { useUiLanguage } from '../i18n';
import { runnerErrorMessage as errorMessage } from '../screens/ExerciseRunner/errorMessage';
import { exerciseDisplayResource } from '../lib/courseResources';
import { withLearnerInstructions } from '../lib/instructions';
import { canWorkOffline } from '../offline/engine';
import { useConnectivity } from './useConnectivity';
import { isLastWorkable, setProgress } from '../screens/ExerciseRunner/offlineSet';

const NONE_BLOCKED: ReadonlySet<string> = new Set();



export interface ExerciseRunnerController {
  state: RunnerState;
  /** 1-based position and size of the set, for the progress bar. */
  progress: { current: number; total: number };
  isLast: boolean;
  /** Called by the body component when its answer / submittability changes. */
  setAnswer: (answer: unknown, canSubmit: boolean) => void;
  /**
   * Hand in one question of a set that is answered a question at a time
   * (`short_answer`, plan 51 §3.3; `multiple_choice`, plan 53 §3.3) and get its
   * verdict. Opens the attempt if it is not open yet, so the answers and the
   * Check that closes the set land on the same attempt.
   *
   * The answer is passed whole rather than as a string: the two templates hand
   * in different things — written text, or a picked option — and which one is
   * read is decided by the attempt's own template on the server, never named
   * here.
   */
  answerQuestion: (
    questionId: string,
    answer: AnswerQuestionAnswer,
  ) => Promise<AnswerQuestionResponse>;
  /**
   * Check one sentence of a `sentence_schema` set (plan 52 §3.3) and get its marks.
   * Repeatable, unlike `answerQuestion`; opens the attempt the same way, so the
   * sentences and the Check that closes the set land on the same attempt.
   */
  checkRow: (
    rowId: string,
    placement: Record<string, string[]>,
    reveal: boolean,
  ) => Promise<CheckRowResponse>;
  /**
   * Check the whole block — a `multiple_choice_group` table (plan 54 §8 Q6, variant D) or
   * a `sort_into_buckets` board (plan 66 §3.1) — and get the server's verdict. Opens the
   * attempt the same way its two siblings do.
   *
   * Repeatable, and that is the type: a check reports which parts are wrong, the learner
   * fixes them, and the next check goes onto the very same attempt — the engine reopens a
   * scored practice attempt and spends one of the author's budget on it. A reveal closes
   * the block with the score it already had.
   *
   * Unlike `checkRow`, this *is* the submit: there is no separate endpoint, and the
   * engine refuses a further check once the block is closed. So there is no footer Check
   * left to close the item with, and the body reports the closing verdict through
   * `finishTable` instead. Every other body ignores both.
   *
   * The answer travels as the body built it, like the footer's: what a check carries is
   * the template's business, and this hook never reads it.
   */
  checkTable: (submittedAnswer: unknown) => Promise<SubmitAttemptResponse>;
  /**
   * Record the check that closed the table and move the runner to feedback.
   *
   * The other half of `checkTable`, and separate from it because closedness is a fact
   * about a template's own verdict: this hook does not read `details`, and the body that
   * understands them decides. The time is taken here, where the answering clock lives.
   */
  finishTable: (verdict: SubmitAttemptResponse) => void;
  /**
   * The attempt for the item on screen, opened — or joined, when one is already in progress —
   * and its id handed to the body (`read_aloud`, plan 70 phase 10).
   *
   * A recording is uploaded as an asset of the attempt it answers, so the attempt must exist
   * before the first take goes up, and the takes of a phone killed mid-way must stay on the
   * attempt they were made for. `checkTable` then submits onto this same attempt.
   */
  openAttempt: () => Promise<string>;
  /**
   * Go on with an attempt already checked: the next check is sent onto it, as a re-check, instead
   * of a fresh attempt whose first check would count words already marked right as unaided
   * (`word_bank_gap_fill`, platform plan 903). Ignored once an attempt is open here; `null` lets
   * go of an adopted one. When the engine will not take it, `checkTable` opens a fresh attempt.
   */
  adoptAttempt: (attemptId: string | null) => void;
  /**
   * The exercise as the attempt's start answered it — the projection with what only an attempt
   * knows (`read_aloud`: the prompts carried from the try before). Null until an attempt was
   * opened through `openAttempt`.
   */
  openedContent: () => Record<string, unknown> | null;
  /**
   * Keep the body's unfinished work on the attempt (`PUT …/draft`; platform plan 91, 1.8-84),
   * opening it — or joining the one in progress — first. Called by a body only once there is
   * something typed, so an exercise opened and left still creates nothing. On the phone's own
   * attempt (offline) it goes to the local engine and its outbox.
   */
  saveDraft: (draftAnswer: unknown) => Promise<void>;
  /** Footer "Check": start + submit an attempt and grade server-side. */
  check: () => void;
  /** Footer "Continue": advance to the next item (or complete the set). */
  advance: () => void;
  /** Retry loading the current item after a load error. */
  retry: () => void;
  /** Footer "Try again": re-answer the same wrong item as a fresh attempt. */
  retryAttempt: () => void;
}

/** How an item opens: on its work in progress, on a hand-in to a reader, or fresh (`null`). */
type Reopened =
  | { handedIn: AttemptRow; handedInOnPhone: boolean; handedInSent: boolean }
  | { resumedAttemptId: string; resumedDraft: unknown }
  | null;

/**
 * Where this item picks up.
 *
 * First the attempt in progress, when it holds work the template resumes (`resumesWork`, platform
 * plan 91, 1.8-84): a text being rewritten after a hand-in is newer than that hand-in, and opening
 * on the old work hid it — the learner saw the past text and none of the new one. Then the hand-in
 * this item reopens on, if it was handed in to a reader before (OQ-S3 s19) — see
 * `handedInAttempt`. Fails soft: a history that cannot be read opens a fresh attempt, which is
 * what the runner did before there was anything to reopen.
 */
async function reopenOn(exerciseId: string, templateCode: string): Promise<Reopened> {
  if (DRAFT_TEMPLATES.has(templateCode)) {
    const open = await findOpenAttempt(exerciseId).catch(() => null);
    if (open !== null && resumesWork(templateCode, open)) {
      return { resumedAttemptId: open.attemptId, resumedDraft: open.draftAnswer ?? null };
    }
  }
  if (!HANDED_IN_TEMPLATES.has(templateCode)) return null;
  try {
    const rows = await recentAttempts(exerciseId, HANDED_IN_LOOKBACK);
    const handedIn = handedInAttempt(templateCode, rows);
    if (handedIn === null) return null;
    // Corrections begun again after that hand-in and kept on the phone are what the learner left
    // (platform plan 903): the body opens on them.
    if (KEPT_ON_PHONE.has(templateCode)) {
      const draft = await readLocalDraft(exerciseId);
      if (draft !== null && draftIsNewer(draft, handedIn.submittedAt)) return null;
    }
    // The phone's own copy (read offline): still queued, or already sent (1.4.8).
    const local = isLocalAttempt(handedIn.id);
    const waiting = local && exerciseOutboxStore.isWaiting(handedIn.id);
    return { handedIn, handedInOnPhone: local, handedInSent: local && !waiting };
  } catch {
    return null;
  }
}

/** The load's action for what `reopenOn` found; a resumed attempt becomes the item's attempt. */
function loaded(
  shown: ExerciseDisplay,
  reopened: Reopened,
  attemptId: { current: string | null },
  uiLanguage: string,
) {
  // The server orders instructions for the language it was asked in; a copy kept under another
  // one, or before plan 100, is put in the learner's order here (Р4).
  const display = withLearnerInstructions(shown, uiLanguage);
  if (reopened !== null && 'resumedAttemptId' in reopened) {
    attemptId.current = reopened.resumedAttemptId;
    return { type: 'LOAD_SUCCESS' as const, display, resumedDraft: reopened.resumedDraft };
  }
  return { type: 'LOAD_SUCCESS' as const, display, ...(reopened ?? {}) };
}

/**
 * Orchestrates the exercise runner state machine with its side effects:
 * fetching display content per item, running the server-side attempt on
 * Check, and timing each item. Grading is entirely server-side — this hook
 * passes the body's opaque answer straight to the submit endpoint and never
 * inspects it.
 *
 * The attempt is created lazily on first use rather than when the exercise
 * opens, so opening an exercise and leaving without answering creates no
 * server-side attempt and cannot leave a dangling IN_PROGRESS attempt (which
 * would 409 a later start). First use is Check for every template that is
 * checked once, and the first question handed in for a `short_answer` set —
 * which is answered a question at a time onto the very same attempt that Check
 * then closes (plan 51 §3.3).
 */
export function useExerciseRunner(
  exerciseIds: string[],
  startIndex: number,
): ExerciseRunnerController {
  const uiLanguage = useUiLanguage();
  const [state, dispatch] = useReducer(
    runnerReducer,
    undefined,
    () => initRunnerState(exerciseIds, startIndex),
  );

  const mounted = useRef(true);
  // When the current item's answering clock started, for timeSpentSeconds.
  const answeringStartedAtRef = useRef(Date.now());
  // Single-flight guard for the start+submit round-trip.
  const checkInFlightRef = useRef(false);
  // The attempt this item is being answered on, once there is one. Held here
  // rather than created inside `check`, because a set answered a question at a
  // time opens it earlier: the answers and the closing submit have to be the
  // same attempt, or the questions already handed in would be left on an
  // abandoned row (plan 51 §3.3). Cleared when a fresh item loads and on a retry.
  const attemptIdRef = useRef<string | null>(null);
  /** The id `adoptAttempt` put there, while no attempt was opened by this screen itself. */
  const adoptedRef = useRef<string | null>(null);
  const startedContentRef = useRef<Record<string, unknown> | null>(null);
  // Serialises the lazy open, so two quick taps cannot start two attempts.
  const openingRef = useRef<Promise<string> | null>(null);

  /*
    Offline, the exercises of the set the phone cannot work (no judge here, or not downloaded)
    are passed by unopened (platform plan 91, 1.8-170; owner, 20.12) — only in `offline`, never in
    `unknown`. `null` while the phone is still finding out: the next item waits for the answer.
  */
  const net = useConnectivity();
  const [blocked, setBlocked] = useState<ReadonlySet<string> | null>(() =>
    net === 'offline' ? null : NONE_BLOCKED,
  );
  const setKey = exerciseIds.join(',');
  useEffect(() => {
    if (net !== 'offline') {
      setBlocked(NONE_BLOCKED);
      return;
    }
    let live = true;
    setBlocked(null);
    const ids = setKey === '' ? [] : setKey.split(',');
    void Promise.all(ids.map(canWorkOffline)).then(works => {
      if (live) setBlocked(new Set(ids.filter((_, i) => !works[i])));
    });
    return () => {
      live = false;
    };
  }, [net, setKey]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Load the current item's display whenever we enter the 'loading' phase.
  // Phase 6 open item: display content is near-immutable, so a cached copy
  // (memory, then the AsyncStorage snapshot) is an acceptable fallback for
  // offline reading — but unlike course home/lesson reader this does NOT
  // paint the cache first, since Check/submit still needs the network
  // regardless, so there's no benefit to showing cached content ahead of a
  // fast successful fetch.
  useEffect(() => {
    if (state.phase !== 'loading') return;
    const exerciseId = currentExerciseId(state);
    if (!exerciseId) return;
    if (blocked === null) return;
    if (blocked.has(exerciseId)) {
      dispatch({ type: 'SKIP' });
      return;
    }
    // A fresh item is a fresh attempt; the previous one is closed or abandoned.
    attemptIdRef.current = null;
    adoptedRef.current = null;
    openingRef.current = null;
    const resource = exerciseDisplayResource(exerciseId, uiLanguage);
    const cacheKey = resource.key;

    let cancelled = false;
    (async () => {
      try {
        const display = await resource.load();
        if (cancelled || !mounted.current) return;
        setMemoryCache(cacheKey, display);
        void writeCacheSnapshot(cacheKey, display);
        // Work already with a reader opens on itself, not on a blank attempt (OQ-S3 s19).
        const reopened = await reopenOn(exerciseId, display.templateCode);
        if (cancelled || !mounted.current) return;
        answeringStartedAtRef.current = Date.now();
        dispatch(loaded(display, reopened, attemptIdRef, uiLanguage));
      } catch (e) {
        if (cancelled || !mounted.current) return;
        // Under this language first, then a copy downloaded under another one (the learner
        // may have switched the app's language since the unit was downloaded).
        const cached = await readCachedAny<ExerciseDisplay>([cacheKey, ...(resource.fallbackKeys ?? [])]);
        if (cancelled || !mounted.current) return;
        if (cached) {
          const reopened = await reopenOn(exerciseId, cached.templateCode);
          if (cancelled || !mounted.current) return;
          answeringStartedAtRef.current = Date.now();
          dispatch(loaded(cached, reopened, attemptIdRef, uiLanguage));
          return;
        }
        dispatch({ type: 'LOAD_FAILURE', message: errorMessage(e) });
      }
    })();

    return () => {
      cancelled = true;
    };
    // idx identifies the item; phase gating prevents re-fetching after success.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.idx, uiLanguage, blocked]);

  const setAnswer = useCallback((answer: unknown, canSubmit: boolean) => {
    dispatch({ type: 'ANSWER_CHANGE', answer, canSubmit });
  }, []);

  /**
   * The attempt for the item on screen, opened on first use.
   *
   * Still lazy, for the reason it always was: opening an exercise and leaving
   * without answering must create nothing, or the next start would 409 against
   * a dangling IN_PROGRESS attempt. What changed is who may trigger it — Check,
   * as before, and a body handing in its first question.
   *
   * Every first move joins an attempt already in progress instead of failing on its 409.
   * One left empty elsewhere — the web opens an attempt when an exercise is shown — used to
   * stop a question-at-a-time set or a row check here with nothing the learner could do
   * (OQ-48). Joining loses nothing: an attempt with work on it is resumed by the engine
   * anyway, and an empty one holds nothing to lose.
   */
  const openAttempt = useCallback(
    (exerciseId: string, display: ExerciseDisplay): Promise<string> => {
      const open = attemptIdRef.current;
      if (open !== null) return Promise.resolve(open);
      if (openingRef.current !== null) return openingRef.current;

      // PRACTICE so the feedback reveals the correct answer; grading is done
      // by the server regardless of mode.
      startedContentRef.current = null;
      const pending = startOrJoinAttempt(exerciseId, {
        language: display.targetLanguage,
        mode: 'PRACTICE',
      })
        .then(attempt => {
          attemptIdRef.current = attempt.attemptId;
          startedContentRef.current = attempt.exerciseContent ?? null;
          return attempt.attemptId;
        })
        .finally(() => {
          openingRef.current = null;
        });

      openingRef.current = pending;
      return pending;
    },
    [],
  );

  // Read off the state rather than through `currentExerciseId(state)`, so the
  // callback's dependencies are the two things it actually uses.
  const openExerciseId = state.exerciseIds[state.idx];
  const openDisplay = state.display;
  const answerQuestion = useCallback(
    async (
      questionId: string,
      answer: AnswerQuestionAnswer,
    ): Promise<AnswerQuestionResponse> => {
      if (!openExerciseId || !openDisplay) {
        throw new Error('No exercise is open');
      }
      const attemptId = await openAttempt(openExerciseId, openDisplay);
      return answerQuestionRequest(openExerciseId, attemptId, { questionId, ...answer });
    },
    [openExerciseId, openDisplay, openAttempt],
  );

  const checkRow = useCallback(
    async (
      rowId: string,
      placement: Record<string, string[]>,
      reveal: boolean,
    ): Promise<CheckRowResponse> => {
      if (!openExerciseId || !openDisplay) {
        throw new Error('No exercise is open');
      }
      const attemptId = await openAttempt(openExerciseId, openDisplay);
      return checkRowRequest(openExerciseId, attemptId, { rowId, placement, reveal });
    },
    [openExerciseId, openDisplay, openAttempt],
  );

  const checkTable = useCallback(
    async (submittedAnswer: unknown): Promise<SubmitAttemptResponse> => {
      if (!openExerciseId || !openDisplay) {
        throw new Error('No exercise is open');
      }
      // Joins an attempt left in progress rather than failing on 409, as the web's attempt
      // route does: the check is a submit, so the orphan is simply closed by it.
      const send = async () =>
        submitAttempt(openExerciseId, await openAttempt(openExerciseId, openDisplay), {
          submittedAnswer,
          timeSpentSeconds: Math.max(
            0,
            Math.round((Date.now() - answeringStartedAtRef.current) / 1000),
          ),
          locale: uiLanguage,
        });
      if (adoptedRef.current === null) return send();
      try {
        const verdict = await send();
        adoptedRef.current = null;
        return verdict;
      } catch {
        // The adopted attempt is not to be had — closed elsewhere, or out of reach while the
        // phone can work on its own: a fresh one takes the check.
        attemptIdRef.current = null;
        adoptedRef.current = null;
        return send();
      }
    },
    [openExerciseId, openDisplay, openAttempt, uiLanguage],
  );

  const adoptAttempt = useCallback((attemptId: string | null) => {
    if (attemptId === null) {
      if (adoptedRef.current === null) return;
      attemptIdRef.current = null;
      adoptedRef.current = null;
      return;
    }
    if (attemptIdRef.current !== null || openingRef.current !== null) return;
    attemptIdRef.current = attemptId;
    adoptedRef.current = attemptId;
  }, []);

  const openedContent = useCallback(() => startedContentRef.current, []);

  const openForBody = useCallback(async (): Promise<string> => {
    if (!openExerciseId || !openDisplay) {
      throw new Error('No exercise is open');
    }
    return openAttempt(openExerciseId, openDisplay);
  }, [openExerciseId, openDisplay, openAttempt]);

  const saveDraft = useCallback(
    async (draftAnswer: unknown): Promise<void> => {
      if (!openExerciseId || !openDisplay) throw new Error('No exercise is open');
      const attemptId = await openAttempt(openExerciseId, openDisplay);
      await saveDraftRequest(openExerciseId, attemptId, draftAnswer);
    },
    [openExerciseId, openDisplay, openAttempt],
  );

  const finishTable = useCallback((verdict: SubmitAttemptResponse) => {
    dispatch({
      type: 'BODY_SUBMITTED',
      verdict,
      timeSpentSeconds: Math.max(
        0,
        Math.round((Date.now() - answeringStartedAtRef.current) / 1000),
      ),
    });
  }, []);

  const check = useCallback(async () => {
    if (state.phase !== 'answering' || !state.canSubmit) return;
    if (checkInFlightRef.current) return;
    const exerciseId = state.exerciseIds[state.idx];
    const display = state.display;
    if (!exerciseId || !display) return;

    checkInFlightRef.current = true;
    dispatch({ type: 'CHECK_START' });
    const timeSpentSeconds = Math.max(
      0,
      Math.round((Date.now() - answeringStartedAtRef.current) / 1000),
    );
    try {
      // Whatever the body already opened — a set answered a question at a time
      // has its answers on this attempt, and closing a different one would
      // leave them unread. With nothing opened yet, an attempt left in progress
      // (a killed app, a double start on the web) is joined rather than refused:
      // the hand-in closes it, as the web's attempt route does. Refusing left the
      // exercise unanswerable on the phone for as long as that attempt stayed open.
      const attemptId = await openAttempt(exerciseId, display);
      const verdict = await submitAttempt(exerciseId, attemptId, {
        submittedAnswer: state.answer,
        timeSpentSeconds,
        locale: uiLanguage,
      });
      if (!mounted.current) return;
      dispatch({ type: 'CHECK_SUCCESS', verdict, timeSpentSeconds });
    } catch (e) {
      if (!mounted.current) return;
      dispatch({ type: 'CHECK_FAILURE', message: errorMessage(e) });
    } finally {
      checkInFlightRef.current = false;
    }
  }, [state.phase, state.canSubmit, state.display, state.answer, state.idx, state.exerciseIds, uiLanguage, openAttempt]);

  const advance = useCallback(() => {
    dispatch({ type: 'ADVANCE' });
  }, []);

  // Nothing is posted to progress when the set completes (plan 76, 2.6): whether an
  // exercise passed, or went to a teacher, is the engine's to record, and it does —
  // from the attempt this hook submitted, online or replayed from the outbox. Posting
  // `completed: true` per item here marked failed exercises and unjudged work as done.

  const retry = useCallback(() => {
    dispatch({ type: 'LOAD_START' });
  }, []);

  const retryAttempt = useCallback(() => {
    // Timer restarts here: the retry's timeSpentSeconds should measure the
    // second attempt, not include time spent reading the first verdict.
    answeringStartedAtRef.current = Date.now();
    // A retry is a new attempt: the one just submitted is closed, and reusing
    // its id would be submitting twice.
    attemptIdRef.current = null;
    adoptedRef.current = null;
    openingRef.current = null;
    dispatch({ type: 'RETRY_ITEM' });
  }, []);

  const progress = useMemo(
    () => setProgress(state.exerciseIds, state.idx, blocked ?? NONE_BLOCKED),
    [state.idx, state.exerciseIds, blocked],
  );

  return {
    state,
    progress,
    isLast: isLastExercise(state) || isLastWorkable(state.exerciseIds, state.idx, blocked ?? NONE_BLOCKED),
    setAnswer,
    answerQuestion,
    checkRow,
    checkTable,
    finishTable,
    openAttempt: openForBody,
    adoptAttempt,
    openedContent,
    saveDraft,
    check,
    advance,
    retry,
    retryAttempt,
  };
}
