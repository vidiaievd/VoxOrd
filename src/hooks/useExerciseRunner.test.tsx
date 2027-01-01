import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { useExerciseRunner, type ExerciseRunnerController } from './useExerciseRunner';

const mockStartOrJoin = jest.fn();
const mockAnswerQuestion = jest.fn();
const mockCheckRow = jest.fn();
const mockRecentAttempts = jest.fn();
const mockFindOpenAttempt = jest.fn().mockResolvedValue(null);
const mockSaveDraft = jest.fn();
const mockSubmit = jest.fn();
let mockTemplateCode: string | undefined;
jest.mock('../api/exercises', () => ({
  recentAttempts: (...args: unknown[]) => mockRecentAttempts(...args),
  findOpenAttempt: (...args: unknown[]) => mockFindOpenAttempt(...args),
  saveDraft: (...args: unknown[]) => mockSaveDraft(...args),
  isLocalAttempt: (id: string) => id.startsWith('offline:'),
  startOrJoinAttempt: (...args: unknown[]) => mockStartOrJoin(...args),
  answerQuestion: (...args: unknown[]) => mockAnswerQuestion(...args),
  checkRow: (...args: unknown[]) => mockCheckRow(...args),
  submitAttempt: (...args: unknown[]) => mockSubmit(...args),
}));

jest.mock('../lib/courseResources', () => ({
  exerciseDisplayResource: (exerciseId: string) => ({
    key: `exercise-display:${exerciseId}`,
    load: async () => ({ id: exerciseId, targetLanguage: 'nb', templateCode: mockTemplateCode }),
  }),
}));

jest.mock('../lib/swrCache', () => ({
  readCachedAny: async () => null,
  setMemoryCache: () => undefined,
  writeCacheSnapshot: async () => undefined,
}));

jest.mock('../i18n', () => ({ useUiLanguage: () => 'en' }));

let mockNet: 'online' | 'offline' | 'unknown' = 'online';
jest.mock('./useConnectivity', () => ({ useConnectivity: () => mockNet }));
const mockCanWorkOffline = jest.fn(async (_id: string) => true);
jest.mock('../offline/engine', () => ({
  canWorkOffline: (id: string) => mockCanWorkOffline(id),
}));

let controller!: ExerciseRunnerController;
function Harness() {
  controller = useExerciseRunner(['ex-1'], 0);
  return null;
}

async function mountLoaded() {
  await act(async () => {
    ReactTestRenderer.create(<Harness />);
  });
  expect(controller.state.phase).not.toBe('loading');
}

describe('useExerciseRunner — the first move joins an attempt left open (OQ-48)', () => {
  beforeEach(() => {
    mockStartOrJoin.mockReset().mockResolvedValue({ attemptId: 'att-open' });
    mockAnswerQuestion.mockReset().mockResolvedValue({});
    mockCheckRow.mockReset().mockResolvedValue({});
  });

  it('a question handed in starts-or-joins, then answers onto that attempt', async () => {
    await mountLoaded();
    await act(async () => {
      await controller.answerQuestion('q-1', { text: 'svar' } as never);
    });
    expect(mockStartOrJoin).toHaveBeenCalledWith('ex-1', { language: 'nb', mode: 'PRACTICE' });
    expect(mockAnswerQuestion).toHaveBeenCalledWith('ex-1', 'att-open', {
      questionId: 'q-1',
      text: 'svar',
    });
  });

  it('a row check starts-or-joins as well', async () => {
    await mountLoaded();
    await act(async () => {
      await controller.checkRow('row-1', { a: ['x'] }, false);
    });
    expect(mockStartOrJoin).toHaveBeenCalledTimes(1);
    expect(mockCheckRow).toHaveBeenCalledWith('ex-1', 'att-open', {
      rowId: 'row-1',
      placement: { a: ['x'] },
      reveal: false,
    });
  });

  it('opens the attempt once for two quick moves', async () => {
    await mountLoaded();
    await act(async () => {
      await Promise.all([
        controller.answerQuestion('q-1', { text: 'a' } as never),
        controller.answerQuestion('q-2', { text: 'b' } as never),
      ]);
    });
    expect(mockStartOrJoin).toHaveBeenCalledTimes(1);
    expect(mockAnswerQuestion).toHaveBeenCalledTimes(2);
  });
});

describe('useExerciseRunner — work handed in before reopens on itself (OQ-S3 s19)', () => {
  const sent = {
    id: 'att-sent',
    status: 'ROUTED_FOR_REVIEW',
    templateCode: 'error_correction',
    submittedAnswer: { items: {} },
    draftAnswer: null,
    schoolId: 'school-1',
    aiFirst: true,
  };

  beforeEach(() => {
    mockStartOrJoin.mockReset().mockResolvedValue({ attemptId: 'att-new' });
    mockRecentAttempts.mockReset().mockResolvedValue([sent]);
  });
  afterEach(() => {
    mockTemplateCode = undefined;
  });

  it('opens an error_correction already with the teacher on that hand-in, starting nothing', async () => {
    mockTemplateCode = 'error_correction';
    await mountLoaded();
    expect(mockRecentAttempts).toHaveBeenCalledWith('ex-1', 10);
    expect(controller.state.phase).toBe('feedback');
    expect(controller.state.handedIn?.id).toBe('att-sent');
    expect(controller.state.verdict).toMatchObject({ requiresReview: true, reviewer: 'teacher', aiFirst: true });
    expect(mockStartOrJoin).not.toHaveBeenCalled();
  });

  it('opens a fresh attempt when nothing was handed in, or the history cannot be read', async () => {
    mockTemplateCode = 'writing_task';
    mockRecentAttempts.mockResolvedValue([{ ...sent, templateCode: 'writing_task', status: 'IN_PROGRESS' }]);
    await mountLoaded();
    expect(controller.state.phase).toBe('answering');

    mockRecentAttempts.mockRejectedValue(new Error('offline'));
    await mountLoaded();
    expect(controller.state.phase).toBe('answering');
  });

  it('does not ask about the past of a template checked on the spot', async () => {
    mockTemplateCode = 'multiple_choice';
    await mountLoaded();
    expect(mockRecentAttempts).not.toHaveBeenCalled();
    expect(controller.state.phase).toBe('answering');
  });
});

describe('useExerciseRunner — free-form work in progress opens on its draft (plan 91, 1.8-84)', () => {
  const sent = {
    id: 'att-sent',
    status: 'NO_REVIEWER',
    templateCode: 'writing_task',
    submittedAnswer: { text: 'Gammel tekst.', ticked: [] },
    draftAnswer: null,
    schoolId: null,
  };
  const open = (draftAnswer: unknown, answeredQuestions: unknown[] = []) => ({
    attemptId: 'att-open',
    answeredQuestions,
    checkedRows: [],
    pickedOptions: [],
    questionStates: [],
    segmentStates: [],
    draftAnswer,
  });

  beforeEach(() => {
    mockStartOrJoin.mockReset().mockResolvedValue({ attemptId: 'att-new' });
    mockRecentAttempts.mockReset().mockResolvedValue([sent]);
    mockFindOpenAttempt.mockReset().mockResolvedValue(null);
    mockSaveDraft.mockReset().mockResolvedValue({ savedAt: 'now' });
  });
  afterEach(() => {
    mockTemplateCode = undefined;
  });

  it('a text being rewritten after a hand-in opens on its draft, not on the old work', async () => {
    mockTemplateCode = 'writing_task';
    mockFindOpenAttempt.mockResolvedValue(open({ text: 'Ny tekst', ticked: ['p1'] }));
    await mountLoaded();
    expect(controller.state.phase).toBe('answering');
    expect(controller.state.handedIn).toBeNull();
    expect(controller.state.resumedDraft).toEqual({ text: 'Ny tekst', ticked: ['p1'] });
    expect(mockRecentAttempts).not.toHaveBeenCalled();
  });

  it('the draft is saved onto that same attempt, starting nothing', async () => {
    mockTemplateCode = 'writing_task';
    mockFindOpenAttempt.mockResolvedValue(open({ text: 'Ny tekst', ticked: [] }));
    await mountLoaded();
    await act(async () => {
      await controller.saveDraft({ text: 'Ny tekst, lengre', ticked: [] });
    });
    expect(mockStartOrJoin).not.toHaveBeenCalled();
    expect(mockSaveDraft).toHaveBeenCalledWith('ex-1', 'att-open', { text: 'Ny tekst, lengre', ticked: [] });
  });

  it('an empty attempt in progress still opens on the hand-in', async () => {
    mockTemplateCode = 'writing_task';
    mockFindOpenAttempt.mockResolvedValue(open(null));
    await mountLoaded();
    expect(controller.state.handedIn?.id).toBe('att-sent');
    expect(controller.state.resumedDraft).toBeNull();
  });

  it('with nothing open, the first save opens the attempt', async () => {
    mockTemplateCode = 'writing_task';
    mockRecentAttempts.mockResolvedValue([]);
    await mountLoaded();
    expect(mockStartOrJoin).not.toHaveBeenCalled();
    await act(async () => {
      await controller.saveDraft({ text: 'Hei', ticked: [] });
    });
    expect(mockStartOrJoin).toHaveBeenCalledTimes(1);
    expect(mockSaveDraft).toHaveBeenCalledWith('ex-1', 'att-new', { text: 'Hei', ticked: [] });
  });

  it('a short_answer set with questions in resumes rather than showing a hand-in', async () => {
    mockTemplateCode = 'short_answer';
    mockRecentAttempts.mockResolvedValue([{ ...sent, templateCode: 'short_answer' }]);
    mockFindOpenAttempt.mockResolvedValue(
      open(null, [{ questionId: 'q1', text: 'svar', verdict: 'correct' }]),
    );
    await mountLoaded();
    expect(controller.state.phase).toBe('answering');
    expect(controller.state.handedIn).toBeNull();
  });

  it('a template without drafts never asks for the attempt in progress', async () => {
    mockTemplateCode = 'error_correction';
    await mountLoaded();
    expect(mockFindOpenAttempt).not.toHaveBeenCalled();
  });
});

describe('useExerciseRunner — offline, what the phone cannot work is passed by (plan 91, 1.8-170)', () => {
  let set!: ExerciseRunnerController;
  function SetHarness({ ids }: { ids: string[] }) {
    set = useExerciseRunner(ids, 0);
    return null;
  }
  async function mountSet(ids: string[]) {
    await act(async () => {
      ReactTestRenderer.create(<SetHarness ids={ids} />);
    });
  }

  beforeEach(() => {
    mockTemplateCode = 'fill_in_blank';
    mockRecentAttempts.mockReset().mockResolvedValue([]);
    mockCanWorkOffline.mockReset().mockImplementation(async (id: string) => !id.startsWith('net-'));
  });
  afterEach(() => {
    mockNet = 'online';
  });

  it('skips an exercise the phone cannot work and counts only the workable ones', async () => {
    mockNet = 'offline';
    await mountSet(['net-1', 'ex-2', 'net-3', 'ex-4']);
    expect(set.state.phase).toBe('answering');
    expect(set.state.idx).toBe(1);
    expect(set.state.skipped).toEqual(['net-1']);
    expect(set.progress).toEqual({ current: 1, total: 2 });
    expect(set.isLast).toBe(false);
  });

  it('a set with nothing workable ends with nothing answered', async () => {
    mockNet = 'offline';
    await mountSet(['net-1', 'net-2']);
    expect(set.state.phase).toBe('complete');
    expect(set.state.results).toEqual([]);
    expect(set.state.skipped).toEqual(['net-1', 'net-2']);
  });

  it('online or unknown, nothing is asked and nothing skipped', async () => {
    mockNet = 'unknown';
    await mountSet(['net-1', 'ex-2']);
    expect(set.state.idx).toBe(0);
    expect(set.state.phase).toBe('answering');
    expect(set.state.skipped).toEqual([]);
    expect(mockCanWorkOffline).not.toHaveBeenCalled();
  });
});

describe('useExerciseRunner — going on with an attempt already checked (platform plan 903)', () => {
  beforeEach(() => {
    mockStartOrJoin.mockReset().mockResolvedValue({ attemptId: 'att-new' });
    mockSubmit.mockReset().mockResolvedValue({ attemptId: 'x', correct: true });
    mockRecentAttempts.mockReset().mockResolvedValue([]);
    mockTemplateCode = 'word_bank_gap_fill';
  });

  it('sends the check onto the adopted attempt', async () => {
    await mountLoaded();
    act(() => controller.adoptAttempt('att-old'));
    await act(async () => void (await controller.checkTable({})));
    expect(mockSubmit.mock.calls.map((c) => c[1])).toEqual(['att-old']);
    expect(mockStartOrJoin).not.toHaveBeenCalled();
  });

  it('opens a fresh one when the engine will not take it, or the learner starts over', async () => {
    await mountLoaded();
    act(() => controller.adoptAttempt('att-old'));
    mockSubmit.mockRejectedValueOnce(new Error('409'));
    await act(async () => void (await controller.checkTable({})));
    expect(mockSubmit.mock.calls.map((c) => c[1])).toEqual(['att-old', 'att-new']);

    mockSubmit.mockClear();
    await mountLoaded();
    act(() => controller.adoptAttempt('att-old'));
    act(() => controller.adoptAttempt(null));
    await act(async () => void (await controller.checkTable({})));
    expect(mockSubmit.mock.calls.map((c) => c[1])).toEqual(['att-new']);
  });
});
