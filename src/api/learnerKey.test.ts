const mockGet = jest.fn();
const mockPost = jest.fn();
const mockIsLocal = jest.fn((_id: string) => false);

jest.mock('./client', () => {
  const actual = jest.requireActual('./client');
  return {
    ...actual,
    apiClient: {
      get: (...a: unknown[]) => mockGet(...a),
      post: (...a: unknown[]) => mockPost(...a),
    },
  };
});

jest.mock('./exercises', () => ({
  isLocalAttempt: (id: string) => mockIsLocal(id),
}));

import { ApiError } from './client';
import { getAttemptKey, readAdvisory, readAttemptKey, readLearnerKey, sendSelfRating } from './learnerKey';

/** The engine's key and the learner's rating, read as the web reads them (platform plan 91, 1a.5). */

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
  mockIsLocal.mockReset();
  mockIsLocal.mockReturnValue(false);
});

describe('readLearnerKey', () => {
  it('reads a writing_task key and drops what it cannot read', () => {
    const key = readLearnerKey({
      templateCode: 'writing_task',
      model: 'Hei Kari!',
      points: [{ id: 'p1', text: 'Si takk', required: true }, { id: 7 }],
      rubric: [
        { id: 'c1', name: 'Innhold', desc: '', weight: 2, levels: ['a', 'b', 'c', 'd'] },
        { id: 'c2', name: 'Bad', levels: ['a'] },
      ],
    });
    expect(key).toEqual({
      templateCode: 'writing_task',
      model: 'Hei Kari!',
      points: [{ id: 'p1', text: 'Si takk', required: true }],
      rubric: [{ id: 'c1', name: 'Innhold', desc: '', weight: 2, levels: ['a', 'b', 'c', 'd'] }],
    });
  });

  it('a writing_task key with neither model nor rubric is no key', () => {
    expect(readLearnerKey({ templateCode: 'writing_task', model: ' ', points: [] })).toBeNull();
  });

  it('reads translate and error_correction rows', () => {
    expect(
      readLearnerKey({
        templateCode: 'translate_to_target',
        items: [{ id: 'i1', source: 'I live here', target: 'Jeg bor her', alternatives: ['Her bor jeg'], why: '' }],
      }),
    ).toEqual({
      templateCode: 'translate_to_target',
      items: [{ id: 'i1', source: 'I live here', target: 'Jeg bor her', alternatives: ['Her bor jeg'], why: null }],
    });
    const ec = readLearnerKey({
      templateCode: 'error_correction',
      items: [{ id: 'i1', wrong: 'Jeg har gå', corrected: 'Jeg har gått', fixes: [{ wrong: 'gå', fix: 'gått', note: 'Perfektum' }] }],
    });
    expect(ec).toMatchObject({ items: [{ alternatives: [], fixes: [{ type: '', note: 'Perfektum' }] }] });
  });

  it('read_aloud keeps the learner-facing model of a prompt; an unknown template is null', () => {
    expect(
      readLearnerKey({
        templateCode: 'read_aloud',
        mode: 'monologue',
        prompts: [{ id: 'p1', label: 'Om deg', model: 'Jeg heter Ola.' }, { id: 'p2', label: 'Uten' }],
        rubric: null,
      }),
    ).toEqual({
      templateCode: 'read_aloud',
      mode: 'monologue',
      prompts: [
        { id: 'p1', label: 'Om deg', model: 'Jeg heter Ola.' },
        { id: 'p2', label: 'Uten' },
      ],
      rubric: null,
    });
    expect(readLearnerKey({ templateCode: 'match_pairs' })).toBeNull();
    expect(readLearnerKey('nope')).toBeNull();
  });
});

describe('getAttemptKey', () => {
  it('keeps the fields the card needs', async () => {
    mockGet.mockResolvedValue({
      id: 'att-1',
      status: 'NO_REVIEWER',
      templateCode: 'translate_to_target',
      submittedAnswer: [{ itemId: 'i1', text: 'x' }],
      key: { templateCode: 'translate_to_target', items: [{ id: 'i1', source: 's', target: 't' }] },
      selfRating: 'HARD',
    });
    const read = await getAttemptKey('ex-1', 'att-1');
    expect(mockGet).toHaveBeenCalledWith('/api/v1/exercises/ex-1/attempts/att-1');
    expect(read).toEqual({
      status: 'NO_REVIEWER',
      templateCode: 'translate_to_target',
      key: { templateCode: 'translate_to_target', items: [{ id: 'i1', source: 's', target: 't', alternatives: [], why: null }] },
      selfRating: 'HARD',
      advisory: null,
      criteria: new Map(),
    });
  });

  it('names an essay’s marks by the frozen rubric, else by the key’s (platform plan 91, 1.8-91)', () => {
    const rubric = [{ id: 'c1', name: 'Content', desc: '', weight: 1, levels: ['a', 'b', 'c', 'd'] }];
    const key = { templateCode: 'writing_task', model: 'Kjære Ola …', points: [], rubric };
    expect(readAttemptKey({ status: 'NO_REVIEWER', key }).criteria).toEqual(new Map([['c1', 'Content']]));
    expect(
      readAttemptKey({ status: 'NO_REVIEWER', key, rubricSnapshot: { criteria: [{ id: 'c1', name: 'Innhold' }] } }).criteria,
    ).toEqual(new Map([['c1', 'Innhold']]));
  });

  it('work kept on the phone is not asked about', async () => {
    mockIsLocal.mockReturnValue(true);
    expect(await getAttemptKey('ex-1', 'offline:1')).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('an unknown rating is no rating', () => {
    expect(readAttemptKey({ status: 'NO_REVIEWER', selfRating: 'EASY' }).selfRating).toBeNull();
  });
});

describe('sendSelfRating', () => {
  const conflict = (body: Record<string, unknown>) =>
    new ApiError({ message: 'x', status: 409, code: body.code as string, body });

  it('posts the rating', async () => {
    mockPost.mockResolvedValue({ attemptId: 'att-1', rating: 'GOOD', ratedAt: '2026-11-29T10:00:00Z' });
    expect(await sendSelfRating('ex-1', 'att-1', 'GOOD')).toEqual({ ok: true, rating: 'GOOD' });
    expect(mockPost).toHaveBeenCalledWith('/api/v1/exercises/ex-1/attempts/att-1/self-rating', { rating: 'GOOD' });
  });

  it('a rating given on another device is the answer', async () => {
    mockPost.mockRejectedValue(conflict({ code: 'ALREADY_RATED', rating: 'AGAIN', ratedAt: 'x' }));
    expect(await sendSelfRating('ex-1', 'att-1', 'GOOD')).toEqual({ ok: true, rating: 'AGAIN' });
  });

  it('work that is not to be rated closes the buttons; anything else may be tried again', async () => {
    mockPost.mockRejectedValue(conflict({ code: 'NOT_SELF_RATABLE', status: 'SCORED' }));
    expect(await sendSelfRating('ex-1', 'att-1', 'GOOD')).toEqual({ ok: false, reason: 'closed' });
    mockPost.mockRejectedValue(new ApiError({ message: 'x', status: null, code: 'NETWORK_ERROR' }));
    expect(await sendSelfRating('ex-1', 'att-1', 'GOOD')).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('readAdvisory (platform plan 91, 1.8-91)', () => {
  it('none asked for, or a shape it does not know → null', () => {
    expect(readAdvisory(null)).toBeNull();
    expect(readAdvisory(undefined)).toBeNull();
    expect(readAdvisory({ status: 'thinking' })).toBeNull();
  });

  it('outside `ready` nothing suggests, whatever came with it', () => {
    expect(readAdvisory({ status: 'pending', suggestedRating: 'GOOD', comment: 'x', remarks: [{}] })).toEqual({
      status: 'pending',
      suggestedRating: null,
      comment: null,
      remarks: [],
      marks: null,
    });
    expect(readAdvisory({ status: 'unavailable' })?.status).toBe('unavailable');
  });

  it('ready: copied field by field; EASY and broken rows are dropped', () => {
    const advisory = readAdvisory({
      status: 'ready',
      suggestedRating: 'HARD',
      comment: 'Fine.',
      modelId: 'secret-model',
      remarks: [
        {
          itemId: 'i1',
          sentenceIndex: 1,
          aspect: 'grammar',
          fragment: 'har gå',
          comment: 'Participle.',
          suggestion: 'har gått',
          atomRef: { atomType: 'grammar_rule_atom', atomId: 'x' },
        },
        { itemId: 'i2', comment: 7 },
      ],
      marks: [
        { criterionId: 'c1', mark: 3, reason: 'All points.' },
        { criterionId: 'c9', mark: 5, reason: 'Out of scale.' },
      ],
    });
    expect(advisory).toEqual({
      status: 'ready',
      suggestedRating: 'HARD',
      comment: 'Fine.',
      remarks: [
        { itemId: 'i1', sentenceIndex: 1, aspect: 'grammar', fragment: 'har gå', comment: 'Participle.', suggestion: 'har gått' },
      ],
      marks: [{ criterionId: 'c1', mark: 3, reason: 'All points.' }],
    });
    expect(JSON.stringify(advisory)).not.toContain('secret-model');
    expect(readAdvisory({ status: 'ready', suggestedRating: 'EASY', remarks: [] })?.suggestedRating).toBeNull();
  });
});
