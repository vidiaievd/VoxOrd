import { ApiError } from '../api/client';
import type { ExercisePlacement } from '../lib/exerciseReview';
import { loadDueExercises, type ExerciseReviewDeps } from './exerciseReview';

jest.mock('./vocabularyReplica', () => ({
  shouldUseReplica: (e: unknown) => e instanceof Error && (e as { status?: unknown }).status === null,
  vocabularyReplica: {},
}));

const place = (exerciseId: string): ExercisePlacement => ({
  exerciseId,
  courseId: 'course-1',
  unitId: 'unit-1',
  title: 'Familien',
  templateCode: 'word_bank_gap_fill',
});

function deps(overrides: Partial<ExerciseReviewDeps> = {}) {
  let stored: Record<string, ExercisePlacement> = {};
  const d: ExerciseReviewDeps = {
    dueOnline: async () => [
      { exerciseId: 'ex-a', cards: 1, dueAt: 100 },
      { exerciseId: 'ex-b', cards: 2, dueAt: 200 },
    ],
    dueFromCopy: async () => [{ exerciseId: 'ex-a', cards: 1, dueAt: 100 }],
    fetchPlacements: jest.fn(async (ids: readonly string[]) => ids.map(place)),
    readPlacements: async () => ({ ...stored }),
    writePlacements: jest.fn(async (_u: string, p: Record<string, ExercisePlacement>) => {
      stored = p;
    }),
    verdicts: async () => [],
    onPhone: async () => true,
    ...overrides,
  };
  return { d, stored: () => stored };
}

const offlineError = new ApiError({ message: 'Network request failed', status: null });

describe('loadDueExercises', () => {
  it('online asks the engine where every due exercise sits and keeps the answers', async () => {
    const { d, stored } = deps({
      readPlacements: async () => ({ 'ex-a': place('ex-a') }),
    });

    const result = await loadDueExercises('user-1', 'ru', d);

    expect(d.fetchPlacements).toHaveBeenCalledWith(['ex-a', 'ex-b']);
    expect(result).toMatchObject({ fromReplica: false, waiting: 0 });
    expect(result.rows.map(r => r.exerciseId)).toEqual(['ex-a', 'ex-b']);
    expect(Object.keys(stored()).sort()).toEqual(['ex-a', 'ex-b']);
  });

  it('learns a place from the runner\'s own verdict and skips the exercise done since it came due', async () => {
    const { d } = deps({
      dueOnline: async () => {
        throw offlineError;
      },
      dueFromCopy: async () => [
        { exerciseId: 'ex-a', cards: 1, dueAt: 100 },
        { exerciseId: 'ex-b', cards: 2, dueAt: 200 },
      ],
      verdicts: async () => [
        { ...place('ex-a'), at: new Date(150).toISOString() },
        { ...place('ex-b'), at: new Date(50).toISOString() },
      ],
    });

    const result = await loadDueExercises('user-1', 'ru', d);

    expect(d.fetchPlacements).not.toHaveBeenCalled();
    expect(result.rows.map(r => r.exerciseId)).toEqual(['ex-b']);
  });

  // Platform plan 91, 1.8-76: «Gap-Fill» written down by the runner before 1.8-72 stayed for good.
  it("online replaces a title the phone wrote down earlier with the engine's", async () => {
    const { d, stored } = deps({
      readPlacements: async () => ({ 'ex-a': { ...place('ex-a'), title: 'Gap-Fill' } }),
      fetchPlacements: jest.fn(async (ids: readonly string[]) =>
        ids.map(id => ({ ...place(id), title: id === 'ex-a' ? null : 'Husker du teksten? — 1A' })),
      ),
    });

    const result = await loadDueExercises('user-1', 'ru', d);

    expect(result.rows.map(r => r.title)).toEqual([null, 'Husker du teksten? — 1A']);
    expect(stored()['ex-a']?.title).toBeNull();
  });

  // 1.8-77: the overlay lets a verdict go once the server has it; the phone's copy may be older.
  it('keeps the latest verdict with the place, so a settled one still hides the exercise offline', async () => {
    const online = deps({
      verdicts: async () => [{ ...place('ex-a'), at: new Date(150).toISOString() }],
    });
    await loadDueExercises('user-1', 'ru', online.d);
    expect(online.stored()['ex-a']?.doneAt).toBe(150);

    const kept = online.stored();
    const offline = deps({
      dueOnline: async () => {
        throw offlineError;
      },
      dueFromCopy: async () => [
        { exerciseId: 'ex-a', cards: 1, dueAt: 100 },
        { exerciseId: 'ex-b', cards: 1, dueAt: 200 },
      ],
      readPlacements: async () => ({ ...kept }),
      verdicts: async () => [],
    });

    const result = await loadDueExercises('user-1', 'ru', offline.d);

    expect(result.rows.map(r => r.exerciseId)).toEqual(['ex-b']);
  });

  it('offline reads the copy, asks nobody, and counts what is not on the phone as waiting', async () => {
    const { d } = deps({
      dueOnline: async () => {
        throw offlineError;
      },
      dueFromCopy: async () => [
        { exerciseId: 'ex-a', cards: 1, dueAt: 100 },
        { exerciseId: 'ex-b', cards: 1, dueAt: 200 },
      ],
      readPlacements: async () => ({ 'ex-a': place('ex-a'), 'ex-b': place('ex-b') }),
      onPhone: async id => id === 'ex-a',
    });

    const result = await loadDueExercises('user-1', 'ru', d);

    expect(d.fetchPlacements).not.toHaveBeenCalled();
    expect(result).toMatchObject({ fromReplica: true, waiting: 1 });
    expect(result.rows.map(r => r.exerciseId)).toEqual(['ex-a']);
  });

  it('lets a refusal stand, and an offline failure without a copy', async () => {
    const refusal = new ApiError({ message: 'Forbidden', status: 403 });
    await expect(
      loadDueExercises('user-1', 'ru', deps({ dueOnline: async () => Promise.reject(refusal) }).d),
    ).rejects.toBe(refusal);
    await expect(
      loadDueExercises(
        'user-1',
        'ru',
        deps({ dueOnline: async () => Promise.reject(offlineError), dueFromCopy: async () => null }).d,
      ),
    ).rejects.toBe(offlineError);
  });

  it('still lists the queue when the engine cannot place it', async () => {
    const { d } = deps({ fetchPlacements: async () => Promise.reject(new Error('503')) });
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await loadDueExercises('user-1', 'ru', d);

    expect(result.rows).toEqual([]);
  });
});
