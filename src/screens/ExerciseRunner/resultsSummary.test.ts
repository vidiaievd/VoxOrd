import { buildResultsSummary, formatSetTime, toneOf } from './resultsSummary';
import type { ItemResult } from './runnerMachine';
import type { SubmitAttemptResponse } from '../../api/exercises';

function verdict(overrides: Partial<SubmitAttemptResponse>): SubmitAttemptResponse {
  return {
    attemptId: 'a',
    correct: false,
    score: null,
    requiresReview: false,
    feedback: { summary: '' },
    ...overrides,
  };
}

function result(
  overrides: Partial<SubmitAttemptResponse>,
  timeSpentSeconds = 10,
  exerciseId = 'ex',
): ItemResult {
  return { exerciseId, verdict: verdict(overrides), timeSpentSeconds };
}

describe('buildResultsSummary', () => {
  // Platform plan 91, 1.4.8: offline work said «waits for the teacher» to a learner with no school.
  it('keeps work handed in offline apart: not waiting for a teacher, not self-checked', () => {
    const s = buildResultsSummary([
      result({ requiresReview: true, onPhone: true }, 41, 'w1'),
      result({ requiresReview: true, onPhone: true }, 10, 'w1'),
    ]);
    expect(s.onPhone).toBe(2);
    expect(s.onPhoneIds).toEqual(['w1']);
    expect(s.waitingTeacher).toBe(0);
    expect(s.waitingAi).toBe(0);
    expect(s.needsReview).toBe(0);
    expect(s.selfChecked).toBe(0);
    expect(s.counted).toBe(0);
    expect(s.accuracy).toBeNull();
    expect(s.tone).toBe('HandedIn');
  });

  it('keeps work sent since apart from work still on the phone', () => {
    const s = buildResultsSummary([
      result({ requiresReview: true, onPhone: true, sent: true }, 20, 'w1'),
      result({ requiresReview: true, onPhone: true }, 20, 'w2'),
    ]);
    expect(s.sent).toBe(1);
    expect(s.sentIds).toEqual(['w1']);
    expect(s.onPhone).toBe(1);
    expect(s.onPhoneIds).toEqual(['w2']);
    expect(s.needsReview).toBe(0);
  });

  it('counts an offline set beside work checked on the spot', () => {
    const s = buildResultsSummary([
      result({ correct: true, passed: true, score: 100 }, 5, 'mc'),
      result({ requiresReview: true, onPhone: true }, 30, 'w1'),
      result({ requiresReview: true, reviewer: 'teacher' }, 30, 'w2'),
    ]);
    expect(s.correct).toBe(1);
    expect(s.onPhone).toBe(1);
    expect(s.waitingTeacher).toBe(1);
    expect(s.reviewIds).toEqual(['w2']);
  });

  it('returns all-zero for an empty set', () => {
    expect(buildResultsSummary([])).toEqual({
      total: 0,
      correct: 0,
      counted: 0,
      needsReview: 0,
      incorrect: 0,
      selfChecked: 0,
      selfCheckedIds: [],
      accuracy: null,
      tone: 'HandedIn',
      totalTimeSpentSeconds: 0,
      reviewIds: [],
      wrongIds: [],
      waitingTeacher: 0,
      waitingAi: 0,
      onPhone: 0,
      onPhoneIds: [],
      sent: 0,
      sentIds: [],
    });
  });

  it('buckets correct, needsReview, and incorrect disjointly', () => {
    const results = [
      result({ correct: true, score: 100 }),
      result({ correct: false, requiresReview: true }),
      result({ correct: false, requiresReview: false, score: 0 }),
    ];
    const summary = buildResultsSummary(results);
    expect(summary.total).toBe(3);
    expect(summary.correct).toBe(1);
    expect(summary.needsReview).toBe(1);
    expect(summary.incorrect).toBe(1);
    // The handed-in item is neither right nor wrong: 1 of the 2 checked on the spot.
    expect(summary.accuracy).toBeCloseTo(1 / 2);
    expect(summary.tone).toBe('Okay');
  });

  it('calls an all-review set (e.g. writing_task) handed in — neither a failure nor «Excellent»', () => {
    const results = [result({ requiresReview: true }), result({ requiresReview: true })];
    const summary = buildResultsSummary(results);
    expect(summary.accuracy).toBeNull();
    expect(summary.tone).toBe('HandedIn');
    expect(summary.correct).toBe(0);
  });

  it('does not count work waiting for a teacher as passed (OQ-110)', () => {
    // An essay the model provisionally sent back, still with the teacher: not «1 of 1».
    const summary = buildResultsSummary([
      result({ requiresReview: true, reviewer: 'teacher', aiFirst: true }, 5, 'essay'),
    ]);
    expect(summary.correct).toBe(0);
    expect(summary.needsReview).toBe(1);
    expect(summary.tone).toBe('HandedIn');
  });

  it('titles a mixed set by what was checked on the spot only', () => {
    const summary = buildResultsSummary([
      result({ correct: true, score: 100 }, 5, 'mc'),
      result({ requiresReview: true, reviewer: 'teacher' }, 5, 'essay'),
    ]);
    expect(summary.correct).toBe(1);
    expect(summary.tone).toBe('Excellent');
  });

  it('sums time spent across all items', () => {
    const results = [result({}, 12), result({}, 8)];
    expect(buildResultsSummary(results).totalTimeSpentSeconds).toBe(20);
  });
});

describe('buildResultsSummary — rows and waiting', () => {
  it('lists the handed-in and the wrong exercises once each, in set order', () => {
    const summary = buildResultsSummary([
      result({ correct: false }, 5, 'b'),
      result({ correct: false, requiresReview: true }, 5, 'w'),
      result({ correct: false }, 5, 'a'),
      result({ correct: false }, 5, 'b'),
      result({ correct: true }, 5, 'c'),
    ]);
    expect(summary.wrongIds).toEqual(['b', 'a']);
    expect(summary.reviewIds).toEqual(['w']);
  });

  it('splits the waiting work by reviewer and leaves out what nobody will read', () => {
    const summary = buildResultsSummary([
      result({ requiresReview: true, reviewer: 'teacher' }, 5, 'a'),
      result({ requiresReview: true }, 5, 'b'),
      result({ requiresReview: true, reviewer: 'ai' }, 5, 'c'),
      result({ requiresReview: true, reviewer: 'none' }, 5, 'd'),
    ]);
    expect(summary.needsReview).toBe(3);
    expect(summary.reviewIds).toEqual(['a', 'b', 'c']);
    expect(summary.waitingTeacher).toBe(2);
    expect(summary.waitingAi).toBe(1);
  });

  // Platform plan 91, 1.8-69: «Under review — 2» over two self-rated pieces nobody will read.
  it('keeps work nobody reads out of «under review» and of the accuracy', () => {
    const summary = buildResultsSummary([
      result({ correct: true, score: 100 }, 5, 'mc'),
      result({ requiresReview: true, reviewer: 'none' }, 5, 'sa'),
      result({ requiresReview: true, reviewer: 'none' }, 5, 'ra'),
      result({ requiresReview: true, reviewer: 'none' }, 5, 'sa'),
    ]);
    expect(summary.needsReview).toBe(0);
    expect(summary.reviewIds).toEqual([]);
    expect(summary.selfChecked).toBe(3);
    expect(summary.selfCheckedIds).toEqual(['sa', 'ra']);
    expect(summary.correct).toBe(1);
    expect(summary.accuracy).toBe(1);
    expect(summary.tone).toBe('Excellent');
  });

  // Platform plan 91, 1.8-81: the course counts such work done on hand-in (1.8-71); the set's
  // «counted» tile said «0 of 2» over the same two pieces.
  it('counts work nobody reads as the course does, and nothing it waits on', () => {
    const summary = buildResultsSummary([
      result({ requiresReview: true, reviewer: 'none' }, 5, 'ra'),
      result({ requiresReview: true, reviewer: 'none' }, 5, 'wt'),
      result({ requiresReview: true, reviewer: 'teacher' }, 5, 'es'),
      result({ correct: false, score: 0 }, 5, 'mc'),
    ]);
    expect(summary.counted).toBe(2);
    expect(summary.correct).toBe(0);
    expect(summary.accuracy).toBe(0);
  });
});

describe('toneOf', () => {
  it('steps by the share right', () => {
    expect(toneOf(1)).toBe('Excellent');
    expect(toneOf(0.75)).toBe('Good');
    expect(toneOf(0.5)).toBe('Okay');
    expect(toneOf(0.2)).toBe('KeepGoing');
    expect(toneOf(null)).toBe('HandedIn');
  });
});

describe('formatSetTime', () => {
  it('reads m:ss', () => {
    expect(formatSetTime(0)).toBe('0:00');
    expect(formatSetTime(9)).toBe('0:09');
    expect(formatSetTime(260)).toBe('4:20');
    expect(formatSetTime(3725)).toBe('62:05');
  });
});

describe('a set that passed with an item wrong (plan 90, OQ-S3 s11)', () => {
  it('counts as right, not «with a mistake»', () => {
    const summary = buildResultsSummary([result({ correct: false, score: 75, passed: true }, 10, 'mc')]);
    expect(summary.correct).toBe(1);
    expect(summary.incorrect).toBe(0);
    expect(summary.wrongIds).toEqual([]);
  });

  it('a failed one still counts as wrong', () => {
    const summary = buildResultsSummary([result({ correct: false, score: 50, passed: false }, 10, 'mc')]);
    expect(summary.incorrect).toBe(1);
  });
});

describe('advisory work in a set (platform plan 91, 1.8-91)', () => {
  it('counts as the learner’s own rating, never as waiting for a reader', () => {
    const summary = buildResultsSummary([result({ requiresReview: true, reviewer: 'advisory' }, 10, 'ex-1')]);
    expect(summary).toMatchObject({ selfChecked: 1, needsReview: 0, waitingAi: 0, waitingTeacher: 0 });
  });
});
