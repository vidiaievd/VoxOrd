import {
  asksBeforeLeaving,
  currentExerciseId,
  initRunnerState,
  isLastExercise,
  runnerReducer,
  type RunnerState,
} from './runnerMachine';
import type { ExerciseDisplay } from '../../api/types';
import type { AttemptRow, SubmitAttemptResponse } from '../../api/exercises';

const display = (id: string): ExerciseDisplay => ({
  id,
  templateCode: 'multiple_choice',
  targetLanguage: 'no',
  content: { question: 'q' },
});

const verdict = (correct: boolean, requiresReview = false): SubmitAttemptResponse => ({
  attemptId: 'att-1',
  correct,
  score: correct ? 100 : 0,
  requiresReview,
  feedback: { summary: correct ? 'Correct' : 'Try again' },
});

/** Walk a fresh runner to the 'answering' phase of its current item. */
function toAnswering(ids: string[], startIndex = 0): RunnerState {
  let s = initRunnerState(ids, startIndex);
  s = runnerReducer(s, { type: 'LOAD_SUCCESS', display: display(currentExerciseId(s)!) });
  return s;
}

describe('initRunnerState', () => {
  it('starts loading the first item of a non-empty set', () => {
    const s = initRunnerState(['e1', 'e2'], 0);
    expect(s.phase).toBe('loading');
    expect(s.idx).toBe(0);
    expect(currentExerciseId(s)).toBe('e1');
  });

  it('is immediately complete for an empty set', () => {
    const s = initRunnerState([], 0);
    expect(s.phase).toBe('complete');
  });

  it('clamps an out-of-range start index into the set', () => {
    expect(initRunnerState(['a', 'b', 'c'], 9).idx).toBe(2);
    expect(initRunnerState(['a', 'b', 'c'], -3).idx).toBe(0);
  });
});

describe('load transitions', () => {
  it('loading → answering on LOAD_SUCCESS', () => {
    const s = runnerReducer(initRunnerState(['e1']), {
      type: 'LOAD_SUCCESS',
      display: display('e1'),
    });
    expect(s.phase).toBe('answering');
    expect(s.display?.id).toBe('e1');
  });

  it('loading → loadError on LOAD_FAILURE, and LOAD_START retries', () => {
    let s = runnerReducer(initRunnerState(['e1']), {
      type: 'LOAD_FAILURE',
      message: 'network',
    });
    expect(s.phase).toBe('loadError');
    expect(s.loadError).toBe('network');

    s = runnerReducer(s, { type: 'LOAD_START' });
    expect(s.phase).toBe('loading');
    expect(s.loadError).toBeNull();
  });

  it('ignores LOAD_SUCCESS when not loading (stale response after advance)', () => {
    const answering = toAnswering(['e1']);
    const s = runnerReducer(answering, { type: 'LOAD_SUCCESS', display: display('other') });
    expect(s).toBe(answering);
  });
});

describe('answer + check transitions', () => {
  it('records the answer and submittability while answering', () => {
    const s = runnerReducer(toAnswering(['e1']), {
      type: 'ANSWER_CHANGE',
      answer: { selectedId: 'opt-2' },
      canSubmit: true,
    });
    expect(s.answer).toEqual({ selectedId: 'opt-2' });
    expect(s.canSubmit).toBe(true);
  });

  it('does not enter checking when nothing is submittable', () => {
    const s = runnerReducer(toAnswering(['e1']), { type: 'CHECK_START' });
    expect(s.phase).toBe('answering');
  });

  it('answering → checking → feedback on a successful submit', () => {
    let s = runnerReducer(toAnswering(['e1']), {
      type: 'ANSWER_CHANGE',
      answer: { selectedId: 'opt-2' },
      canSubmit: true,
    });
    s = runnerReducer(s, { type: 'CHECK_START' });
    expect(s.phase).toBe('checking');

    s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(true), timeSpentSeconds: 5 });
    expect(s.phase).toBe('feedback');
    expect(s.verdict?.correct).toBe(true);
    expect(s.results).toEqual([{ exerciseId: 'e1', verdict: verdict(true), timeSpentSeconds: 5 }]);
  });

  it('a second CHECK_START while checking is a no-op (single-shot submit)', () => {
    let s = runnerReducer(toAnswering(['e1']), {
      type: 'ANSWER_CHANGE',
      answer: 'x',
      canSubmit: true,
    });
    s = runnerReducer(s, { type: 'CHECK_START' });
    const checking = s;
    s = runnerReducer(s, { type: 'CHECK_START' });
    expect(s).toBe(checking);
  });

  it('CHECK_FAILURE returns to answering, keeps the answer, surfaces the error', () => {
    let s = runnerReducer(toAnswering(['e1']), {
      type: 'ANSWER_CHANGE',
      answer: 'keep-me',
      canSubmit: true,
    });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_FAILURE', message: 'offline' });
    expect(s.phase).toBe('answering');
    expect(s.answer).toBe('keep-me');
    expect(s.canSubmit).toBe(true);
    expect(s.submitError).toBe('offline');
  });

  it('editing the answer clears a stale submit error', () => {
    let s = runnerReducer(toAnswering(['e1']), {
      type: 'ANSWER_CHANGE',
      answer: 'a',
      canSubmit: true,
    });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_FAILURE', message: 'offline' });
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'b', canSubmit: true });
    expect(s.submitError).toBeNull();
  });
});

describe('advance transitions', () => {
  it('advances to the next item and resets per-item state', () => {
    let s = toAnswering(['e1', 'e2'], 0);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'a', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(true), timeSpentSeconds: 3 });
    s = runnerReducer(s, { type: 'ADVANCE' });

    expect(s.idx).toBe(1);
    expect(s.phase).toBe('loading');
    expect(currentExerciseId(s)).toBe('e2');
    expect(s.display).toBeNull();
    expect(s.answer).toBeNull();
    expect(s.canSubmit).toBe(false);
    expect(s.verdict).toBeNull();
    expect(s.results).toHaveLength(1);
  });

  it('completes the set after advancing past the last item', () => {
    let s = toAnswering(['only'], 0);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'a', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(false), timeSpentSeconds: 8 });
    expect(isLastExercise(s)).toBe(true);

    s = runnerReducer(s, { type: 'ADVANCE' });
    expect(s.phase).toBe('complete');
    expect(s.results).toEqual([{ exerciseId: 'only', verdict: verdict(false), timeSpentSeconds: 8 }]);
  });

  it('ignores ADVANCE outside the feedback phase', () => {
    const answering = toAnswering(['e1', 'e2']);
    expect(runnerReducer(answering, { type: 'ADVANCE' })).toBe(answering);
  });
});

describe('retry transitions', () => {
  function toWrongFeedback(ids: string[]): RunnerState {
    let s = toAnswering(ids, 0);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'a', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    return runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(false), timeSpentSeconds: 4 });
  }

  it('a wrong verdict returns to answering, drops its result, and bumps attemptSeq', () => {
    const s = runnerReducer(toWrongFeedback(['e1']), { type: 'RETRY_ITEM' });
    expect(s.phase).toBe('answering');
    expect(s.answer).toBeNull();
    expect(s.canSubmit).toBe(false);
    expect(s.verdict).toBeNull();
    expect(s.results).toEqual([]);
    expect(s.attemptSeq).toBe(1);
    expect(s.display?.id).toBe('e1'); // same item, no re-fetch
  });

  it('is a no-op on a correct verdict', () => {
    let s = toAnswering(['e1']);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'a', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(true), timeSpentSeconds: 2 });
    expect(runnerReducer(s, { type: 'RETRY_ITEM' })).toBe(s);
  });

  it('is a no-op on a requiresReview verdict (nothing graded to retry)', () => {
    let s = toAnswering(['e1']);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'a', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, {
      type: 'CHECK_SUCCESS',
      verdict: verdict(false, true),
      timeSpentSeconds: 2,
    });
    expect(runnerReducer(s, { type: 'RETRY_ITEM' })).toBe(s);
  });

  // Platform plan 91, 1.8-67: a writing_task nobody reads may be written anew at once.
  it('starts a writing_task handed in to nobody afresh, but not one a teacher will read', () => {
    const handIn = (reviewer: 'none' | 'teacher') => {
      let s = initRunnerState(['w1'], 0);
      s = runnerReducer(s, {
        type: 'LOAD_SUCCESS',
        display: { ...display('w1'), templateCode: 'writing_task' },
      });
      s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: { text: 'Hei' }, canSubmit: true });
      s = runnerReducer(s, { type: 'CHECK_START' });
      return runnerReducer(s, {
        type: 'CHECK_SUCCESS',
        verdict: { ...verdict(false, true), reviewer },
        timeSpentSeconds: 30,
      });
    };

    const unread = handIn('none');
    const again = runnerReducer(unread, { type: 'RETRY_ITEM' });
    expect(again.phase).toBe('answering');
    expect(again.answer).toBeNull();
    expect(again.verdict).toBeNull();
    expect(again.attemptSeq).toBe(unread.attemptSeq + 1);

    const toTeacher = handIn('teacher');
    expect(runnerReducer(toTeacher, { type: 'RETRY_ITEM' })).toBe(toTeacher);
  });

  it('is a no-op outside the feedback phase', () => {
    const answering = toAnswering(['e1']);
    expect(runnerReducer(answering, { type: 'RETRY_ITEM' })).toBe(answering);
  });

  it('only drops the current item\'s result, keeping earlier items', () => {
    let s = toAnswering(['e1', 'e2'], 0);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'a', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(true), timeSpentSeconds: 1 });
    s = runnerReducer(s, { type: 'ADVANCE' });
    s = runnerReducer(s, { type: 'LOAD_SUCCESS', display: display('e2') });
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'b', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(false), timeSpentSeconds: 3 });
    expect(s.results).toHaveLength(2);

    s = runnerReducer(s, { type: 'RETRY_ITEM' });
    expect(s.results).toEqual([{ exerciseId: 'e1', verdict: verdict(true), timeSpentSeconds: 1 }]);
  });

  it('a subsequent correct retry re-adds a fresh result for the same item', () => {
    let s = toWrongFeedback(['e1']);
    s = runnerReducer(s, { type: 'RETRY_ITEM' });
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: 'a', canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(true), timeSpentSeconds: 6 });
    expect(s.results).toEqual([{ exerciseId: 'e1', verdict: verdict(true), timeSpentSeconds: 6 }]);
  });
});

describe('BODY_SUBMITTED', () => {
  // `multiple_choice_group` only: its body runs its own checks against the server and the
  // check that closes the table is also the submit that closes the item (plan 54 §8 Q6).
  it('records the result and moves to feedback without passing through checking', () => {
    let s = toAnswering(['e1', 'e2']);
    s = runnerReducer(s, {
      type: 'BODY_SUBMITTED',
      verdict: verdict(true),
      timeSpentSeconds: 12,
    });

    expect(s.phase).toBe('feedback');
    expect(s.verdict).toEqual(verdict(true));
    expect(s.results).toEqual([
      { exerciseId: 'e1', verdict: verdict(true), timeSpentSeconds: 12 },
    ]);
  });

  it('clears a submit error left by an earlier failure', () => {
    let s = toAnswering(['e1']);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: null, canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    s = runnerReducer(s, { type: 'CHECK_FAILURE', message: 'offline' });
    expect(s.submitError).toBe('offline');

    s = runnerReducer(s, { type: 'BODY_SUBMITTED', verdict: verdict(false), timeSpentSeconds: 4 });
    expect(s.phase).toBe('feedback');
    expect(s.submitError).toBeNull();
  });

  // A second report for the same item would record the result twice, and the shell's own
  // Check path must stay the only way out of 'checking'.
  it.each(['feedback', 'checking'] as const)('is ignored from %s', phase => {
    let s = toAnswering(['e1']);
    s = runnerReducer(s, { type: 'ANSWER_CHANGE', answer: null, canSubmit: true });
    s = runnerReducer(s, { type: 'CHECK_START' });
    if (phase === 'feedback') {
      s = runnerReducer(s, { type: 'CHECK_SUCCESS', verdict: verdict(true), timeSpentSeconds: 1 });
    }

    const after = runnerReducer(s, {
      type: 'BODY_SUBMITTED',
      verdict: verdict(false),
      timeSpentSeconds: 9,
    });
    expect(after).toBe(s);
  });

  it('advances to the next item exactly as a footer check does', () => {
    let s = toAnswering(['e1', 'e2']);
    s = runnerReducer(s, { type: 'BODY_SUBMITTED', verdict: verdict(true), timeSpentSeconds: 7 });
    s = runnerReducer(s, { type: 'ADVANCE' });

    expect(s.phase).toBe('loading');
    expect(currentExerciseId(s)).toBe('e2');
    expect(s.results).toHaveLength(1);
  });
});

describe('reopening a hand-in (OQ-S3 s19)', () => {
  const essay = (id: string): ExerciseDisplay => ({ ...display(id), templateCode: 'writing_task' });
  const sent: AttemptRow = {
    id: 'sent-1',
    status: 'ROUTED_FOR_REVIEW',
    templateCode: 'writing_task',
    submittedAnswer: { text: 'Hei', ticked: [] },
    draftAnswer: null,
    schoolId: 'school-1',
    aiFirst: true,
  };

  it('opens on the hand-in and its verdict, not on a fresh attempt', () => {
    const s = runnerReducer(initRunnerState(['w1']), {
      type: 'LOAD_SUCCESS',
      display: essay('w1'),
      handedIn: sent,
    });
    expect(s.phase).toBe('feedback');
    expect(s.handedIn).toBe(sent);
    expect(s.verdict).toMatchObject({ attemptId: 'sent-1', requiresReview: true, reviewer: 'teacher', aiFirst: true });
    // In the set's results as it stands — waiting, never passed — and marked as not news.
    expect(s.results).toEqual([{ exerciseId: 'w1', verdict: s.verdict, timeSpentSeconds: 0, reopened: true }]);
  });

  it('«Again» opens a clean attempt and drops the reopened result', () => {
    const reopened = runnerReducer(initRunnerState(['w1']), {
      type: 'LOAD_SUCCESS',
      display: essay('w1'),
      handedIn: { ...sent, status: 'RETURNED', reviewedBy: 'teacher', passed: false },
    });
    const s = runnerReducer(reopened, { type: 'RETRY_ITEM' });
    expect(s.phase).toBe('answering');
    expect(s.handedIn).toBeNull();
    expect(s.results).toEqual([]);
    expect(s.attemptSeq).toBe(1);
  });

  it('moves on from a reopened item like from any verdict', () => {
    const s0 = runnerReducer(initRunnerState(['w1', 'w2']), {
      type: 'LOAD_SUCCESS',
      display: essay('w1'),
      handedIn: sent,
    });
    const s = runnerReducer(s0, { type: 'ADVANCE' });
    expect(s.phase).toBe('loading');
    expect(s.idx).toBe(1);
    expect(s.handedIn).toBeNull();
    expect(s.results).toHaveLength(1);
  });

  it('keeps work kept on the phone apart from work on the server', () => {
    const s = runnerReducer(initRunnerState(['w1']), {
      type: 'LOAD_SUCCESS',
      display: essay('w1'),
      handedIn: sent,
      handedInOnPhone: true,
    });
    expect(s.verdict).toMatchObject({ onPhone: true });
    expect(s.handedInOnPhone).toBe(true);
  });
});

describe('asksBeforeLeaving', () => {
  // 1.4.8: Back on a hand-in reopened from Today warned «your unsent answer will be lost».
  it('asks only while an answer is on screen and not handed in', () => {
    expect(asksBeforeLeaving('answering')).toBe(true);
    expect(asksBeforeLeaving('checking')).toBe(true);
    expect(asksBeforeLeaving('feedback')).toBe(false);
    expect(asksBeforeLeaving('loading')).toBe(false);
    expect(asksBeforeLeaving('loadError')).toBe(false);
    expect(asksBeforeLeaving('complete')).toBe(false);
  });
});

describe('SKIP — offline, an item the phone cannot work (plan 91, 1.8-170)', () => {
  it('passes the loading item by and loads the next', () => {
    const s = runnerReducer(initRunnerState(['a', 'b']), { type: 'SKIP' });
    expect(s.idx).toBe(1);
    expect(s.phase).toBe('loading');
    expect(s.skipped).toEqual(['a']);
  });

  it('closes the set on the last item, keeping the results', () => {
    const s = runnerReducer(initRunnerState(['a'], 0), { type: 'SKIP' });
    expect(s.phase).toBe('complete');
    expect(s.skipped).toEqual(['a']);
    expect(s.results).toEqual([]);
  });

  it('is ignored once the item has opened', () => {
    const open = { ...initRunnerState(['a', 'b']), phase: 'answering' as const };
    expect(runnerReducer(open, { type: 'SKIP' })).toBe(open);
  });
});
