import { dueExerciseRows, foldDueExercises, type ExercisePlacement } from './exerciseReview';

const place = (exerciseId: string, unitId: string | null = 'unit-1'): ExercisePlacement => ({
  exerciseId,
  courseId: 'course-1',
  unitId,
  title: null,
  templateCode: 'word_bank_gap_fill',
});

describe('foldDueExercises', () => {
  it('folds an exercise and its gaps into one row, words left out, earliest first', () => {
    const due = foldDueExercises([
      { contentType: 'VOCABULARY_WORD', contentId: 'item-1', dueAt: 1 },
      { contentType: 'EXERCISE_GAP', contentId: 'ex-b#p1', dueAt: '1970-01-01T00:00:00.300Z' },
      { contentType: 'EXERCISE', contentId: 'ex-a', dueAt: 500 },
      { contentType: 'EXERCISE_GAP', contentId: 'ex-b#p2', dueAt: 200 },
    ]);

    expect(due).toEqual([
      { exerciseId: 'ex-b', cards: 2, dueAt: 200 },
      { exerciseId: 'ex-a', cards: 1, dueAt: 500 },
    ]);
  });
});

describe('dueExerciseRows', () => {
  const rules = (overrides: Partial<Parameters<typeof dueExerciseRows>[1]> = {}) => ({
    placements: new Map([
      ['ex-a', place('ex-a')],
      ['ex-b', place('ex-b')],
      ['ex-gone', place('ex-gone', null)],
    ]),
    offline: false,
    onPhone: new Set<string>(),
    doneAt: new Map<string, number>(),
    ...overrides,
  });
  const due = [
    { exerciseId: 'ex-a', cards: 1, dueAt: 100 },
    { exerciseId: 'ex-b', cards: 3, dueAt: 200 },
    { exerciseId: 'ex-gone', cards: 1, dueAt: 300 },
    { exerciseId: 'ex-unknown', cards: 1, dueAt: 400 },
  ];

  it('online opens every placed exercise and drops what opens nowhere', () => {
    const result = dueExerciseRows(due, rules());

    expect(result.rows.map(r => [r.exerciseId, r.unitId, r.cards])).toEqual([
      ['ex-a', 'unit-1', 1],
      ['ex-b', 'unit-1', 3],
    ]);
    expect(result.waiting).toBe(0);
  });

  it('offline opens only what is on the phone; the rest waits for the connection', () => {
    const result = dueExerciseRows(due, rules({ offline: true, onPhone: new Set(['ex-b']) }));

    expect(result.rows.map(r => r.exerciseId)).toEqual(['ex-b']);
    // ex-a not on the phone, ex-unknown not placed yet; ex-gone is in no unit at all.
    expect(result.waiting).toBe(2);
  });

  it('takes an exercise done since it came due off the list, not one done before', () => {
    const result = dueExerciseRows(due, rules({ doneAt: new Map([['ex-a', 150], ['ex-b', 150]]) }));

    expect(result.rows.map(r => r.exerciseId)).toEqual(['ex-b']);
  });
});
