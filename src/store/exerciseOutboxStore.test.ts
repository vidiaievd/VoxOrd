const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async (key: string) => mockStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mockStorage.set(key, value);
    },
  }),
}));

const mockRemote = {
  startAttempt: jest.fn(),
  abandonAttempt: jest.fn(),
  startOrJoinAttempt: jest.fn(),
  submitAttempt: jest.fn(),
  answerQuestion: jest.fn(),
  checkRow: jest.fn(),
  revealAnswers: jest.fn(),
  selfCheck: jest.fn(),
  saveDraft: jest.fn(),
  getAttempt: jest.fn(),
};
jest.mock('../api/exercises', () => ({
  get remoteAttempts() {
    return mockRemote;
  },
}));
const mockSchoolGet = jest.fn();
jest.mock('../api/client', () => {
  const actual = jest.requireActual('../api/client');
  return { ...actual, apiClient: { get: (...args: unknown[]) => mockSchoolGet(...args) } };
});
const mockUpsert = jest.fn();
jest.mock('../api/progress', () => ({ upsertProgress: (...args: unknown[]) => mockUpsert(...args) }));

import { ApiError } from '../api/client';
import { authStore } from './authStore';
import { exerciseOutboxStore } from './exerciseOutboxStore';

const LEARNER = { id: 'user-1', email: 'a@b.c', roles: ['student'] };
const OTHER = { id: 'user-2', email: 'x@y.z', roles: ['student'] };
const offline = () => new ApiError({ message: 'offline', status: null, code: 'NETWORK_ERROR' });

const attempt = (id: string, userId = LEARNER.id) => ({
  id,
  userId,
  exerciseId: `ex-${id}`,
  targetLanguage: 'nb',
});
const submitOp = (answer: unknown) => ({
  op: 'submit' as const,
  body: { submittedAnswer: answer, timeSpentSeconds: 5, locale: 'ru' },
});
// A lesson read offline: the one kind of progress still queued (plan 76, 2.6).
const progress = (contentId: string) => ({
  contentType: 'LESSON' as const,
  contentId,
  timeSpentSeconds: 12,
  completed: true,
});

let serverIds = 0;
beforeEach(async () => {
  Object.values(mockRemote).forEach(fn => fn.mockReset());
  mockRemote.startOrJoinAttempt.mockImplementation(async () => ({ attemptId: `srv-${++serverIds}` }));
  // By default the server attempt is the phone's own start, dated as the phone dated it.
  mockRemote.getAttempt.mockImplementation(async (_ex: string, id: string) => ({
    id,
    status: 'IN_PROGRESS',
    startedAt: '2026-10-14T08:00:00.000Z',
  }));
  mockUpsert.mockReset().mockResolvedValue({});
  // Drain whatever a previous test left, whoever's it is.
  for (const user of [OTHER, LEARNER]) {
    authStore.setSignedIn(user);
    await exerciseOutboxStore.flush();
  }
  Object.values(mockRemote).forEach(fn => fn.mockClear());
  mockUpsert.mockClear();
});

describe('exerciseOutboxStore', () => {
  it('names the exercises handed in on the phone, not those still open (platform plan 91, 1.8-85)', async () => {
    await exerciseOutboxStore.recordLocalOp({ ...attempt('h-open'), status: 'IN_PROGRESS' }, { op: 'draft', draftAnswer: 'x' });
    await exerciseOutboxStore.recordLocalOp({ ...attempt('h-done'), status: 'IN_PROGRESS' }, { op: 'draft', draftAnswer: 'y' });
    expect(exerciseOutboxStore.handedInExerciseIds().size).toBe(0);

    // The hand-in joins the same entry and marks it.
    await exerciseOutboxStore.recordLocalOp({ ...attempt('h-done'), status: 'SCORED' }, submitOp(1));
    // Another learner's hand-in on the same phone is theirs.
    await exerciseOutboxStore.recordLocalOp({ ...attempt('h-other', OTHER.id), status: 'SCORED' }, submitOp(1));

    expect([...exerciseOutboxStore.handedInExerciseIds()]).toEqual(['ex-h-done']);

    await exerciseOutboxStore.flush();
    expect(exerciseOutboxStore.handedInExerciseIds().size).toBe(0);
  });

  // 1.4.8: offline, a work sent long ago reopened as «kept on the phone, goes out later».
  it('says whether a local attempt still waits, and not once it went out', async () => {
    await exerciseOutboxStore.recordLocalOp({ ...attempt('w'), status: 'SCORED' }, submitOp(1));
    expect(exerciseOutboxStore.isWaiting('w')).toBe(true);
    expect(exerciseOutboxStore.isWaiting('never-queued')).toBe(false);

    await exerciseOutboxStore.flush();
    expect(exerciseOutboxStore.isWaiting('w')).toBe(false);
  });

  it('replays a local attempt on one server attempt, call by call, then the progress behind it', async () => {
    await exerciseOutboxStore.recordLocalOp(attempt('a'), submitOp({ x: 1 }));
    await exerciseOutboxStore.recordLocalOp(attempt('a'), { op: 'reveal' });
    await exerciseOutboxStore.enqueueProgress(progress('ex-a'));
    // Joins the entry already queued for the attempt.
    expect(exerciseOutboxStore.pendingCount).toBe(2);

    await exerciseOutboxStore.flush();

    expect(mockRemote.startOrJoinAttempt).toHaveBeenCalledTimes(1);
    const serverId = (await mockRemote.startOrJoinAttempt.mock.results[0].value).attemptId;
    expect(mockRemote.submitAttempt).toHaveBeenCalledWith('ex-a', serverId, submitOp({ x: 1 }).body);
    expect(mockRemote.revealAnswers).toHaveBeenCalledWith('ex-a', serverId);
    // Dated when it was queued: it was queued because the server could not be reached.
    expect(mockUpsert).toHaveBeenCalledWith({ ...progress('ex-a'), occurredAt: expect.any(String) });
    expect(exerciseOutboxStore.pendingCount).toBe(0);
  });

  it('settles an exercise\'s progress queued by an older build without sending it', async () => {
    await exerciseOutboxStore.enqueueProgress({ ...progress('ex-old'), contentType: 'EXERCISE' });

    await exerciseOutboxStore.flush();

    // The attempt ahead of it records the exercise; the server would ignore this anyway.
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(exerciseOutboxStore.pendingCount).toBe(0);
  });

  it('goes on from where it stopped, on the same server attempt', async () => {
    await exerciseOutboxStore.recordLocalOp(attempt('b'), submitOp(1));
    await exerciseOutboxStore.recordLocalOp(attempt('b'), submitOp(2));
    mockRemote.submitAttempt.mockResolvedValueOnce({}).mockRejectedValueOnce(offline());

    await exerciseOutboxStore.flush();
    expect(mockRemote.submitAttempt).toHaveBeenCalledTimes(2);
    expect(exerciseOutboxStore.pendingCount).toBe(1);

    // The learner goes on offline meanwhile; the call joins the same attempt.
    await exerciseOutboxStore.recordLocalOp(attempt('b'), submitOp(3));
    mockRemote.submitAttempt.mockResolvedValue({});
    await exerciseOutboxStore.flush();

    expect(mockRemote.startOrJoinAttempt).toHaveBeenCalledTimes(1);
    const bodies = mockRemote.submitAttempt.mock.calls.map(call => call[2].submittedAnswer);
    // The first went through once; the second is sent again, then the third.
    expect(bodies).toEqual([1, 2, 2, 3]);
    expect(exerciseOutboxStore.pendingCount).toBe(0);
  });

  it('keeps everything, in order, while the server is out of reach', async () => {
    await exerciseOutboxStore.recordLocalOp(attempt('c'), submitOp(1));
    await exerciseOutboxStore.enqueueProgress(progress('ex-c'));
    mockRemote.startOrJoinAttempt.mockRejectedValue(offline());

    await exerciseOutboxStore.flush();

    expect(mockUpsert).not.toHaveBeenCalled();
    expect(exerciseOutboxStore.pendingCount).toBe(2);
    mockRemote.startOrJoinAttempt.mockImplementation(async () => ({ attemptId: 'srv-c' }));
  });

  it('drops a call the server refuses and goes on with the rest', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await exerciseOutboxStore.recordLocalOp(attempt('d'), submitOp(1));
    await exerciseOutboxStore.recordLocalOp(attempt('d'), submitOp(2));
    mockRemote.submitAttempt
      .mockRejectedValueOnce(new ApiError({ message: 'closed', status: 422 }))
      .mockResolvedValueOnce({});

    await exerciseOutboxStore.flush();

    expect(mockRemote.submitAttempt).toHaveBeenCalledTimes(2);
    expect(exerciseOutboxStore.pendingCount).toBe(0);
  });

  it('replays every kind of call by its own route', async () => {
    const a = attempt('e');
    await exerciseOutboxStore.recordLocalOp(a, { op: 'answer', body: { questionId: 'q1', text: 'x' } });
    await exerciseOutboxStore.recordLocalOp(a, {
      op: 'checkRow',
      body: { rowId: 'r1', placement: { s: ['c1'] } },
    });
    await exerciseOutboxStore.recordLocalOp(a, { op: 'selfCheck', draftAnswer: { items: {} } });
    await exerciseOutboxStore.recordLocalOp(a, { op: 'draft', draftAnswer: { d: 1 } });

    await exerciseOutboxStore.flush();

    const serverId = (await mockRemote.startOrJoinAttempt.mock.results[0].value).attemptId;
    expect(mockRemote.answerQuestion).toHaveBeenCalledWith('ex-e', serverId, { questionId: 'q1', text: 'x' });
    expect(mockRemote.checkRow).toHaveBeenCalledWith('ex-e', serverId, {
      rowId: 'r1',
      placement: { s: ['c1'] },
    });
    expect(mockRemote.selfCheck).toHaveBeenCalledWith('ex-e', serverId, { items: {} });
    expect(mockRemote.saveDraft).toHaveBeenCalledWith('ex-e', serverId, { d: 1 });
  });

  it('sends work only in its own learner session', async () => {
    await exerciseOutboxStore.recordLocalOp(attempt('f'), submitOp(1));

    authStore.setSignedIn(OTHER);
    await exerciseOutboxStore.flush();
    expect(mockRemote.startOrJoinAttempt).not.toHaveBeenCalled();
    expect(exerciseOutboxStore.pendingCount).toBe(0);

    authStore.setSignedIn(LEARNER);
    expect(exerciseOutboxStore.pendingCount).toBe(1);
    await exerciseOutboxStore.flush();
    expect(mockRemote.submitAttempt).toHaveBeenCalledTimes(1);
  });

  it('replays each call dated when the phone made it, and the start when it began (offline plan, B4)', async () => {
    const dated = { ...attempt('t'), startedAt: '2026-10-14T08:00:00.000Z' };
    await exerciseOutboxStore.recordLocalOp(dated, {
      op: 'answer',
      body: { questionId: 'q1', text: 'x' },
      at: '2026-10-14T08:01:00.000Z',
    });
    await exerciseOutboxStore.recordLocalOp(dated, { ...submitOp({ x: 1 }), at: '2026-10-14T08:02:00.000Z' });
    await exerciseOutboxStore.recordLocalOp(dated, { op: 'reveal', at: '2026-10-14T08:03:00.000Z' });

    await exerciseOutboxStore.flush();

    expect(mockRemote.startOrJoinAttempt).toHaveBeenCalledWith(
      'ex-t',
      { language: 'nb', mode: 'PRACTICE' },
      { clientAt: '2026-10-14T08:00:00.000Z' },
    );
    const serverId = (await mockRemote.startOrJoinAttempt.mock.results[0].value).attemptId;
    expect(mockRemote.answerQuestion).toHaveBeenCalledWith(
      'ex-t',
      serverId,
      { questionId: 'q1', text: 'x' },
      { clientAt: '2026-10-14T08:01:00.000Z' },
    );
    expect(mockRemote.submitAttempt).toHaveBeenCalledWith('ex-t', serverId, submitOp({ x: 1 }).body, {
      clientAt: '2026-10-14T08:02:00.000Z',
    });
    // The server keeps no time for a reveal.
    expect(mockRemote.revealAnswers).toHaveBeenCalledWith('ex-t', serverId);
  });

  describe('an attempt left open on the web (offline plan, B7.1)', () => {
    const dated = (id: string) => ({ ...attempt(id), startedAt: '2026-10-14T08:00:00.000Z' });

    it('is abandoned, and the replay starts its own, when it began well before the phone', async () => {
      mockRemote.getAttempt.mockImplementationOnce(async (_ex: string, id: string) => ({
        id,
        status: 'IN_PROGRESS',
        startedAt: '2026-10-13T18:00:00.000Z',
      }));
      await exerciseOutboxStore.recordLocalOp(dated('w1'), { ...submitOp({ x: 1 }), at: '2026-10-14T08:02:00.000Z' });

      await exerciseOutboxStore.flush();

      const [first, second] = mockRemote.startOrJoinAttempt.mock.results;
      const web = (await first.value).attemptId;
      const own = (await second.value).attemptId;
      expect(mockRemote.abandonAttempt).toHaveBeenCalledWith('ex-w1', web);
      expect(mockRemote.submitAttempt).toHaveBeenCalledWith('ex-w1', own, submitOp({ x: 1 }).body, {
        clientAt: '2026-10-14T08:02:00.000Z',
      });
    });

    it('is joined when it began moments before — the phone’s own start that got through', async () => {
      mockRemote.getAttempt.mockImplementationOnce(async (_ex: string, id: string) => ({
        id,
        status: 'IN_PROGRESS',
        startedAt: '2026-10-14T07:59:40.000Z',
      }));
      await exerciseOutboxStore.recordLocalOp(dated('w2'), { ...submitOp({ x: 1 }), at: '2026-10-14T08:02:00.000Z' });

      await exerciseOutboxStore.flush();

      expect(mockRemote.abandonAttempt).not.toHaveBeenCalled();
      expect(mockRemote.startOrJoinAttempt).toHaveBeenCalledTimes(1);
    });

    it('is joined when the server will not abandon it', async () => {
      mockRemote.getAttempt.mockImplementationOnce(async (_ex: string, id: string) => ({
        id,
        status: 'SCORED',
        startedAt: '2026-10-13T18:00:00.000Z',
      }));
      mockRemote.abandonAttempt.mockRejectedValueOnce(
        new ApiError({ message: 'board', status: 422, code: null }),
      );
      await exerciseOutboxStore.recordLocalOp(dated('w3'), { ...submitOp({ x: 1 }), at: '2026-10-14T08:02:00.000Z' });

      await exerciseOutboxStore.flush();

      const web = (await mockRemote.startOrJoinAttempt.mock.results[0].value).attemptId;
      expect(mockRemote.submitAttempt).toHaveBeenCalledWith(
        'ex-w3',
        web,
        submitOp({ x: 1 }).body,
        expect.anything(),
      );
      expect(exerciseOutboxStore.pendingCount).toBe(0);
    });
  });

  describe('a minimal_pairs sitting dealt on the phone (offline plan, B6)', () => {
    const draw = [{ n: 1, pairId: 'p', wordId: 'w1', side: 0, optionIds: ['w2', 'w1'] }];
    // Each its own: the local → server id map outlives a test.
    const sitting = (id: string) => ({ ...attempt(id), probeDraw: draw });
    const answerOp = { op: 'answer' as const, body: { questionId: 'p1', optionId: 'w1' } };
    const conflict = (openAttemptId: string) =>
      new ApiError({
        message: 'Another sitting of this exercise is open',
        status: 409,
        code: 'MP_DRAW_CONFLICT',
        body: { code: 'MP_DRAW_CONFLICT', openAttemptId },
      });

    it('starts with the draw it was dealt, never joining whatever is open', async () => {
      mockRemote.startAttempt.mockResolvedValueOnce({ attemptId: 'srv-mp' });
      await exerciseOutboxStore.recordLocalOp(sitting('mp'), answerOp);
      await exerciseOutboxStore.flush();

      expect(mockRemote.startAttempt).toHaveBeenCalledWith('ex-mp', {
        language: 'nb',
        mode: 'PRACTICE',
        probeDraw: draw,
      });
      expect(mockRemote.startOrJoinAttempt).not.toHaveBeenCalled();
      expect(mockRemote.answerQuestion).toHaveBeenCalledWith('ex-mp', 'srv-mp', answerOp.body);
      expect(exerciseOutboxStore.pendingCount).toBe(0);
    });

    it('abandons a sitting left open on the web and starts once more', async () => {
      mockRemote.startAttempt
        .mockRejectedValueOnce(conflict('srv-web'))
        .mockResolvedValueOnce({ attemptId: 'srv-mp' });
      await exerciseOutboxStore.recordLocalOp(sitting('mp2'), answerOp);
      await exerciseOutboxStore.flush();

      expect(mockRemote.abandonAttempt).toHaveBeenCalledWith('ex-mp2', 'srv-web');
      expect(mockRemote.startAttempt).toHaveBeenCalledTimes(2);
      expect(mockRemote.answerQuestion).toHaveBeenCalledWith('ex-mp2', 'srv-mp', answerOp.body);
    });

    it('keeps the sitting while the server is out of reach, and drops one it refuses', async () => {
      mockRemote.startAttempt.mockRejectedValueOnce(offline());
      await exerciseOutboxStore.recordLocalOp(sitting('mp3'), answerOp);
      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.pendingCount).toBe(1);

      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockRemote.startAttempt.mockRejectedValueOnce(
        new ApiError({ message: 'spent', status: 422, code: 'MP_SITTINGS_SPENT' }),
      );
      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.pendingCount).toBe(0);
      expect(mockRemote.answerQuestion).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(expect.stringContaining('MP_SITTINGS_SPENT'));
      error.mockRestore();
    });
  });
});

describe('a school that is read only (plan 90, phase 5)', () => {
  const notActive = (status: 'suspended' | 'closed' | 'purged') =>
    new ApiError({
      message: 'SCHOOL_NOT_ACTIVE',
      status: 409,
      code: 'SCHOOL_NOT_ACTIVE',
      body: { code: 'SCHOOL_NOT_ACTIVE', schoolStatus: status },
    });

  it('keeps an attempt whose start the school refused, marked, instead of dropping it', async () => {
    authStore.setSignedIn(LEARNER);
    await exerciseOutboxStore.recordLocalOp(attempt('s'), submitOp(1));
    mockRemote.startOrJoinAttempt.mockRejectedValueOnce(notActive('suspended'));

    await exerciseOutboxStore.flush();

    expect(exerciseOutboxStore.pendingCount).toBe(1);
    expect(exerciseOutboxStore.heldBySchoolCount).toBe(1);
    expect(mockRemote.submitAttempt).not.toHaveBeenCalled();
  });

  it('lets what is behind a held entry go out, and sends the held one once the school reopens', async () => {
    authStore.setSignedIn(LEARNER);
    await exerciseOutboxStore.recordLocalOp(attempt('h1'), submitOp(1));
    await exerciseOutboxStore.recordLocalOp(attempt('h2'), submitOp(2));
    mockRemote.startOrJoinAttempt.mockRejectedValueOnce(notActive('closed'));

    await exerciseOutboxStore.flush();

    // The first is held; the second went through.
    expect(exerciseOutboxStore.pendingCount).toBe(1);
    expect(exerciseOutboxStore.heldBySchoolCount).toBe(1);
    expect(mockRemote.submitAttempt).toHaveBeenCalledTimes(1);

    await exerciseOutboxStore.flush();

    expect(exerciseOutboxStore.pendingCount).toBe(0);
    expect(exerciseOutboxStore.heldBySchoolCount).toBe(0);
    expect(mockRemote.submitAttempt).toHaveBeenCalledTimes(2);
  });

  it('counts only a suspended school as worth a timer (plan 90, Q16)', async () => {
    authStore.setSignedIn(LEARNER);
    await exerciseOutboxStore.recordLocalOp(attempt('q16-s'), submitOp(1));
    await exerciseOutboxStore.recordLocalOp(attempt('q16-c'), submitOp(2));
    mockRemote.startOrJoinAttempt
      .mockRejectedValueOnce(notActive('suspended'))
      .mockRejectedValueOnce(notActive('closed'));

    await exerciseOutboxStore.flush();

    expect(exerciseOutboxStore.heldBySchoolCount).toBe(2);
    expect(exerciseOutboxStore.waitingForSchoolCount).toBe(1);
  });

  it('drops an entry its purged school refused, and counts it until dismissed (plan 90, Q16)', async () => {
    authStore.setSignedIn(LEARNER);
    await exerciseOutboxStore.recordLocalOp(attempt('q16-p1'), submitOp(1));
    await exerciseOutboxStore.recordLocalOp(attempt('q16-p2'), submitOp(2));
    mockRemote.startOrJoinAttempt.mockRejectedValueOnce(notActive('purged'));

    await exerciseOutboxStore.flush();

    // The purged one is gone, the one behind it went out.
    expect(exerciseOutboxStore.pendingCount).toBe(0);
    expect(exerciseOutboxStore.heldBySchoolCount).toBe(0);
    expect(exerciseOutboxStore.waitingForSchoolCount).toBe(0);
    expect(mockRemote.submitAttempt).toHaveBeenCalledTimes(1);
    expect(exerciseOutboxStore.discardedBySchoolCount).toBe(1);

    // Another learner on the phone does not see it.
    authStore.setSignedIn(OTHER);
    expect(exerciseOutboxStore.discardedBySchoolCount).toBe(0);
    authStore.setSignedIn(LEARNER);

    await exerciseOutboxStore.dismissDiscarded();
    expect(exerciseOutboxStore.discardedBySchoolCount).toBe(0);
  });

  it('drops a held entry once its school, closed before, is purged', async () => {
    authStore.setSignedIn(LEARNER);
    await exerciseOutboxStore.recordLocalOp(attempt('q16-cp'), submitOp(1));
    mockRemote.submitAttempt
      .mockRejectedValueOnce(notActive('closed'))
      .mockRejectedValueOnce(notActive('purged'));

    await exerciseOutboxStore.flush();
    expect(exerciseOutboxStore.heldBySchoolCount).toBe(1);

    await exerciseOutboxStore.flush();
    expect(exerciseOutboxStore.pendingCount).toBe(0);
    expect(exerciseOutboxStore.discardedBySchoolCount).toBe(1);
    await exerciseOutboxStore.dismissDiscarded();
  });

  describe('a 404 after the school held the entry (plan 90, live check s20, finding 4)', () => {
    // The purge deleted the course no one else held: the engine no longer knows the exercise.
    const gone = () => new ApiError({ message: 'Exercise not found', status: 404, code: 'NOT_FOUND' });

    it('counts it as purged when the start is refused with 404', async () => {
      authStore.setSignedIn(LEARNER);
      await exerciseOutboxStore.recordLocalOp(attempt('s20-start'), submitOp(1));
      mockRemote.startOrJoinAttempt
        .mockRejectedValueOnce(notActive('closed'))
        .mockRejectedValueOnce(gone());

      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.heldBySchoolCount).toBe(1);

      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.pendingCount).toBe(0);
      expect(exerciseOutboxStore.discardedBySchoolCount).toBe(1);
      await exerciseOutboxStore.dismissDiscarded();
    });

    it('counts it as purged when a replayed call is refused with 404', async () => {
      authStore.setSignedIn(LEARNER);
      await exerciseOutboxStore.recordLocalOp(attempt('s20-replay'), submitOp(1));
      mockRemote.submitAttempt.mockRejectedValueOnce(notActive('closed')).mockRejectedValueOnce(gone());

      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.heldBySchoolCount).toBe(1);

      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.pendingCount).toBe(0);
      expect(exerciseOutboxStore.discardedBySchoolCount).toBe(1);
      await exerciseOutboxStore.dismissDiscarded();
    });

    it('counts a 404 as purged when the phone was offline through close and purge (s22, finding 6)', async () => {
      authStore.setSignedIn(LEARNER);
      await exerciseOutboxStore.recordLocalOp({ ...attempt('s22-gone'), ownerSchoolId: 'school-1' }, submitOp(1));
      mockRemote.startOrJoinAttempt.mockRejectedValueOnce(gone());
      mockSchoolGet.mockRejectedValueOnce(new ApiError({ message: 'School not found', status: 404, code: 'SCHOOL_NOT_FOUND' }));

      await exerciseOutboxStore.flush();

      expect(mockSchoolGet).toHaveBeenCalledWith('/api/v1/schools/school-1/status');
      expect(exerciseOutboxStore.pendingCount).toBe(0);
      expect(exerciseOutboxStore.discardedBySchoolCount).toBe(1);
      await exerciseOutboxStore.dismissDiscarded();
    });

    it('counts a 404 as purged when the school status says purged (platform plan 91, OQ-139)', async () => {
      authStore.setSignedIn(LEARNER);
      await exerciseOutboxStore.recordLocalOp({ ...attempt('oq139-purged'), ownerSchoolId: 'school-1' }, submitOp(1));
      mockRemote.startOrJoinAttempt.mockRejectedValueOnce(gone());
      mockSchoolGet.mockResolvedValueOnce({ schoolId: 'school-1', status: 'purged', closesAt: null, purgeAt: null });

      await exerciseOutboxStore.flush();

      expect(mockSchoolGet).toHaveBeenCalledWith('/api/v1/schools/school-1/status');
      expect(exerciseOutboxStore.pendingCount).toBe(0);
      expect(exerciseOutboxStore.discardedBySchoolCount).toBe(1);
      await exerciseOutboxStore.dismissDiscarded();
    });

    it('drops a 404 silently when the school still answers (the author removed the exercise)', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      authStore.setSignedIn(LEARNER);
      await exerciseOutboxStore.recordLocalOp({ ...attempt('s22-author'), ownerSchoolId: 'school-1' }, submitOp(1));
      mockRemote.startOrJoinAttempt.mockRejectedValueOnce(gone());
      mockSchoolGet.mockResolvedValueOnce({ id: 'school-1', status: 'active' });

      await exerciseOutboxStore.flush();

      expect(exerciseOutboxStore.pendingCount).toBe(0);
      expect(exerciseOutboxStore.discardedBySchoolCount).toBe(0);
    });

    it('keeps the entry when the school cannot be read for the network', async () => {
      authStore.setSignedIn(LEARNER);
      await exerciseOutboxStore.recordLocalOp({ ...attempt('s22-net'), ownerSchoolId: 'school-1' }, submitOp(1));
      mockRemote.startOrJoinAttempt.mockRejectedValueOnce(gone()).mockResolvedValueOnce({ attemptId: 'srv-net' });
      mockSchoolGet.mockRejectedValueOnce(offline());

      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.pendingCount).toBe(1);
      expect(exerciseOutboxStore.discardedBySchoolCount).toBe(0);

      await exerciseOutboxStore.flush();
      expect(exerciseOutboxStore.pendingCount).toBe(0);
    });

    it('still drops a 404 on an entry no school held, without a notice', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      authStore.setSignedIn(LEARNER);
      await exerciseOutboxStore.recordLocalOp(attempt('s20-free'), submitOp(1));
      mockRemote.startOrJoinAttempt.mockRejectedValueOnce(gone());

      await exerciseOutboxStore.flush();

      expect(exerciseOutboxStore.pendingCount).toBe(0);
      expect(exerciseOutboxStore.discardedBySchoolCount).toBe(0);
    });
  });

  it('holds a call refused mid-replay without skipping it', async () => {
    authStore.setSignedIn(LEARNER);
    await exerciseOutboxStore.recordLocalOp(attempt('m'), submitOp(1));
    mockRemote.submitAttempt.mockRejectedValueOnce(notActive('suspended')).mockResolvedValue({});

    await exerciseOutboxStore.flush();
    expect(exerciseOutboxStore.heldBySchoolCount).toBe(1);

    await exerciseOutboxStore.flush();
    expect(exerciseOutboxStore.pendingCount).toBe(0);
    // Tried again, not counted as sent the first time.
    expect(mockRemote.submitAttempt).toHaveBeenCalledTimes(2);
  });
});
