import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { WorkOutcome } from './WorkOutcome';

/**
 * The end of free-form work on the phone (platform plan 91, step 1a.5): the author's answer,
 * and for work nobody reviews the learner's own rating — plus, rarely, one quiet line.
 */

const mockGetAttemptKey = jest.fn();
const mockSendSelfRating = jest.fn();
const mockSendDispute = jest.fn();
const mockNames = jest.fn();
const mockTrain = jest.fn();
const mockTakePlusHint = jest.fn();
const mockClosePlusHint = jest.fn();
let mockFreePlan = false;

jest.mock('../../api/learnerKey', () => ({
  ...jest.requireActual('../../api/learnerKey'),
  getAttemptKey: (...a: unknown[]) => mockGetAttemptKey(...a),
  sendSelfRating: (...a: unknown[]) => mockSendSelfRating(...a),
  sendDispute: (...a: unknown[]) => mockSendDispute(...a),
}));

jest.mock('../../api/speechTasks', () => ({
  getSpeechTaskNames: (...a: unknown[]) => mockNames(...a),
}));

jest.mock('../../navigation/trainSound', () => ({
  useTrainSound: () => mockTrain,
}));

jest.mock('../../store/plusHintStore', () => ({
  takePlusHint: (...a: unknown[]) => mockTakePlusHint(...a),
  closePlusHint: (...a: unknown[]) => mockClosePlusHint(...a),
}));

jest.mock('../../hooks/useOnFreeOwnPlan', () => ({
  useOnFreeOwnPlan: () => mockFreePlan,
}));

jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      vars === undefined ? key : `${key} ${JSON.stringify(vars)}`,
    language: 'en',
  }),
}));

jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../theme/colors').lightColors }),
}));

jest.mock('../../components/ui', () => ({
  Icon: () => null,
}));

const TRANSLATE_KEY = {
  templateCode: 'translate_to_target',
  items: [{ id: 'i1', source: 'I live here', target: 'Jeg bor her', alternatives: [], why: null }],
};

function texts(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => ([] as unknown[]).concat(node.props.children).filter(c => typeof c === 'string').join(''))
    .join('\n');
}

function button(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  return tree.root.findAll(n => n.type === TouchableOpacity && n.props.accessibilityLabel === label)[0];
}

async function mount(props: Partial<React.ComponentProps<typeof WorkOutcome>> = {}) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <WorkOutcome exerciseId="ex-1" attemptId="att-1" revision="none" {...props} />,
    );
  });
  return tree;
}

beforeEach(() => {
  mockGetAttemptKey.mockReset();
  mockSendSelfRating.mockReset();
  mockTakePlusHint.mockReset();
  mockClosePlusHint.mockReset();
  mockSendDispute.mockReset();
  mockNames.mockReset();
  mockNames.mockResolvedValue(new Map([['a.b', 'Explain why']]));
  mockTrain.mockReset();
  mockTakePlusHint.mockResolvedValue(true);
  mockFreePlan = false;
});

it('work nobody reviews: the author answer and three ratings; a press rates it once', async () => {
  mockGetAttemptKey.mockResolvedValue({ status: 'NO_REVIEWER', templateCode: 'translate_to_target', key: TRANSLATE_KEY, selfRating: null });
  mockSendSelfRating.mockResolvedValue({ ok: true, rating: 'HARD' });
  const tree = await mount();

  expect(texts(tree)).toContain('Jeg bor her');
  expect(texts(tree)).toContain('exerciseRunner.selfReview.askWithKey');
  await act(async () => {
    button(tree, 'exerciseRunner.selfReview.ratingHard').props.onPress();
  });
  expect(mockSendSelfRating).toHaveBeenCalledWith('ex-1', 'att-1', 'HARD');
  expect(texts(tree)).toContain('exerciseRunner.selfReview.ratedAs');
  expect(button(tree, 'exerciseRunner.selfReview.ratingGood')).toBeUndefined();
});

it('rated before: the rating, no buttons', async () => {
  mockGetAttemptKey.mockResolvedValue({ status: 'NO_REVIEWER', templateCode: 'writing_task', key: null, selfRating: 'GOOD' });
  const tree = await mount();
  expect(texts(tree)).toContain('exerciseRunner.selfReview.ratedAs');
  expect(button(tree, 'exerciseRunner.selfReview.ratingAgain')).toBeUndefined();
});

it('beside a verdict: the key, no ratings', async () => {
  mockGetAttemptKey.mockResolvedValue({ status: 'SCORED', templateCode: 'translate_to_target', key: TRANSLATE_KEY, selfRating: null });
  const tree = await mount();
  expect(texts(tree)).toContain('Jeg bor her');
  expect(texts(tree)).not.toContain('exerciseRunner.selfReview.askWithKey');
});

it('a refusal that will not change closes the buttons with a line', async () => {
  mockGetAttemptKey.mockResolvedValue({ status: 'NO_REVIEWER', templateCode: 'writing_task', key: null, selfRating: null });
  mockSendSelfRating.mockResolvedValue({ ok: false, reason: 'closed' });
  const tree = await mount();
  expect(texts(tree)).toContain('exerciseRunner.selfReview.askWithoutKey');
  await act(async () => {
    button(tree, 'exerciseRunner.selfReview.ratingGood').props.onPress();
  });
  expect(texts(tree)).toContain('exerciseRunner.selfReview.rateClosed');
  expect(button(tree, 'exerciseRunner.selfReview.ratingGood').props.disabled).toBe(true);
});

it('nothing at all while unread, on a failed read, or for work on the phone', async () => {
  mockGetAttemptKey.mockRejectedValue(new Error('offline'));
  expect((await mount()).toJSON()).toBeNull();
  mockGetAttemptKey.mockResolvedValue(null);
  expect((await mount()).toJSON()).toBeNull();
  mockGetAttemptKey.mockResolvedValue({ status: 'ROUTED_FOR_REVIEW', templateCode: 'writing_task', key: null, selfRating: null });
  expect((await mount()).toJSON()).toBeNull();
});

it('showKey off draws the rating only, and never points at an answer it does not show', async () => {
  // read_aloud in mode `read` (platform plan 91, 1.8-80): «compare with the author's answer»
  // above three buttons and no answer anywhere sent the learner looking for it.
  mockGetAttemptKey.mockResolvedValue({ status: 'NO_REVIEWER', templateCode: 'translate_to_target', key: TRANSLATE_KEY, selfRating: null });
  const tree = await mount({ showKey: false });
  expect(texts(tree)).not.toContain('Jeg bor her');
  expect(texts(tree)).not.toContain('exerciseRunner.selfReview.askWithKey');
  expect(texts(tree)).toContain('exerciseRunner.selfReview.askWithoutKey');
});

describe('the quiet line about Plus', () => {
  beforeEach(() => {
    mockGetAttemptKey.mockResolvedValue({ status: 'NO_REVIEWER', templateCode: 'writing_task', key: null, selfRating: null });
  });

  it('only on the free plan, when the store allows it; closing hides it', async () => {
    mockFreePlan = true;
    const tree = await mount();
    expect(texts(tree)).toContain('exerciseRunner.selfReview.plusHint');
    await act(async () => {
      button(tree, 'exerciseRunner.selfReview.plusHintClose').props.onPress();
    });
    expect(mockClosePlusHint).toHaveBeenCalled();
    expect(texts(tree)).not.toContain('exerciseRunner.selfReview.plusHint');
  });

  it('not on another plan, and not past the session cap', async () => {
    expect(texts(await mount())).not.toContain('exerciseRunner.selfReview.plusHint');
    expect(mockTakePlusHint).not.toHaveBeenCalled();
    mockFreePlan = true;
    mockTakePlusHint.mockResolvedValue(false);
    expect(texts(await mount())).not.toContain('exerciseRunner.selfReview.plusHint');
  });
});

describe('a model’s advisory review (platform plan 91, 1.8-91)', () => {
  const READY = {
    status: 'ready',
    suggestedRating: 'HARD',
    comment: 'A good translation; the verb slips once.',
    remarks: [
      {
        index: 0,
        disputed: false,
        itemId: 'i1',
        sentenceIndex: 0,
        aspect: 'grammar',
        fragment: 'bo',
        comment: 'Present tense.',
        suggestion: 'bor',
      },
    ],
    marks: null,
    speech: null,
    speechMarks: [],
    availableAt: null,
  };
  const PENDING = {
    status: 'pending',
    suggestedRating: null,
    comment: null,
    remarks: [],
    marks: null,
    speech: null,
    speechMarks: [],
    availableAt: null,
  };
  const read = (advisory: unknown, selfRating: string | null = null) => ({
    status: 'NO_REVIEWER',
    templateCode: 'translate_to_target',
    key: TRANSLATE_KEY,
    selfRating,
    advisory,
    criteria: new Map(),
  });
  const SUGGESTED = 'exerciseRunner.selfReview.ratingHard — exerciseRunner.selfReview.advisory.suggested';

  it('ready: the review labelled as AI’s, its suggestion highlighted, nothing chosen', async () => {
    mockFreePlan = true;
    mockGetAttemptKey.mockResolvedValue(read(READY));
    const tree = await mount();

    const all = texts(tree);
    expect(all).toContain('exerciseRunner.selfReview.advisory.label');
    expect(all).toContain('exerciseRunner.selfReview.advisory.caveat');
    expect(all).toContain('A good translation; the verb slips once.');
    expect(all).toContain('Present tense.');
    expect(all).toContain('exerciseRunner.selfReview.advisory.ask');
    expect(button(tree, SUGGESTED)).toBeDefined();
    // The other two are plain, and nothing is rated until the learner presses.
    expect(button(tree, 'exerciseRunner.selfReview.ratingGood')).toBeDefined();
    expect(button(tree, 'exerciseRunner.selfReview.ratingAgain')).toBeDefined();
    expect(mockSendSelfRating).not.toHaveBeenCalled();
    // A paid key: no line about Plus beside its review.
    expect(all).not.toContain('exerciseRunner.selfReview.plusHint');
  });

  it('a rating other than the suggestion says what AI suggested', async () => {
    mockGetAttemptKey.mockResolvedValue(read(READY));
    mockSendSelfRating.mockResolvedValue({ ok: true, rating: 'GOOD' });
    const tree = await mount();
    await act(async () => {
      button(tree, 'exerciseRunner.selfReview.ratingGood').props.onPress();
    });
    expect(mockSendSelfRating).toHaveBeenCalledWith('ex-1', 'att-1', 'GOOD');
    expect(texts(tree)).toContain('exerciseRunner.selfReview.advisory.ratedOther');
  });

  it('pending: «AI is reading», the learner may rate meanwhile, and the review lands on its own', async () => {
    jest.useFakeTimers();
    try {
      mockGetAttemptKey.mockResolvedValueOnce(read(PENDING)).mockResolvedValue(read(READY));
      const tree = await mount();
      expect(texts(tree)).toContain('exerciseRunner.selfReview.advisory.reading');
      expect(button(tree, 'exerciseRunner.selfReview.ratingHard')).toBeDefined();

      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(mockGetAttemptKey).toHaveBeenCalledTimes(2);
      expect(texts(tree)).toContain('A good translation; the verb slips once.');
      expect(button(tree, SUGGESTED)).toBeDefined();

      // Settled: no more reads.
      await act(async () => {
        jest.advanceTimersByTime(10_000);
      });
      expect(mockGetAttemptKey).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('no review asked for: one read, no polling', async () => {
    jest.useFakeTimers();
    try {
      mockGetAttemptKey.mockResolvedValue(read(null));
      await mount();
      await act(async () => {
        jest.advanceTimersByTime(10_000);
      });
      expect(mockGetAttemptKey).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('unavailable: one line, then the plain rating', async () => {
    mockGetAttemptKey.mockResolvedValue(read({ ...PENDING, status: 'unavailable' }));
    const tree = await mount();
    const all = texts(tree);
    expect(all).toContain('exerciseRunner.selfReview.advisory.unavailable');
    expect(all).not.toContain('exerciseRunner.selfReview.advisory.label');
    expect(all).toContain('exerciseRunner.selfReview.askWithKey');
    expect(button(tree, 'exerciseRunner.selfReview.ratingHard')).toBeDefined();
  });
});

describe('a live answer’s review (platform plan 104)', () => {
  const shown = jest.fn();
  const redo = jest.fn();
  const SPEECH = {
    language: 'nb',
    prompts: [
      { id: 'p1', label: '1. Who got it?', partner: 'Fikk alle?' },
      { id: 'p2', label: '2. Are we done?', partner: null },
    ],
    renderTake: (id: string) => <Text>{`take-${id}`}</Text>,
    onRedo: redo,
    onShown: shown,
  };
  const prompt = (itemId: string, status: 'reviewed' | 'unclear') => ({
    itemId,
    status,
    words: [{ text: 'nei', agreed: true }],
    marks: [{ criterionId: 'c1', mark: 3 }],
    points: status === 'reviewed' ? 6 : null,
    max: status === 'reviewed' ? 9 : null,
  });
  const review = (statuses: ('reviewed' | 'unclear')[]) => ({
    status: 'ready',
    suggestedRating: statuses.includes('reviewed') ? 'GOOD' : null,
    comment: 'You explained the reason.',
    remarks: statuses.includes('reviewed')
      ? [
          {
            index: 0,
            disputed: false,
            itemId: 'p1',
            sentenceIndex: 0,
            aspect: 'order',
            fragment: 'på fredag vi rullet',
            comment: 'The verb follows.',
            suggestion: 'på fredag rullet vi',
          },
        ]
      : [],
    marks: null,
    speech: {
      points: 6,
      max: 9,
      criteria: [{ id: 'c1', name: 'Content', weight: 2, marked: true }],
      prompts: statuses.map((s, i) => prompt(`p${i + 1}`, s)),
    },
    speechMarks: statuses.includes('reviewed')
      ? [{ index: 0, itemKey: 'p1', taskKey: 'a.b', result: 'yes', reason: 'Named.', disputed: false }]
      : [],
    availableAt: null,
  });
  const read = (advisory: unknown) => ({
    status: 'NO_REVIEWER',
    templateCode: 'read_aloud',
    key: null,
    selfRating: null,
    advisory,
    criteria: new Map(),
  });
  const press = async (tree: ReactTestRenderer.ReactTestRenderer, label: string) => {
    const found = tree.root.findAll(
      n => n.type === TouchableOpacity && n.findAllByType(Text).some(x => x.props.children === label),
    )[0];
    await act(async () => {
      found.props.onPress();
    });
  };
  const T = 'exerciseRunner.selfReview.speech';

  beforeEach(() => {
    shown.mockReset();
    redo.mockReset();
  });

  it('prompt by prompt: recording, what was heard, the task mark, the remark, the criteria', async () => {
    mockGetAttemptKey.mockResolvedValue(read(review(['reviewed', 'unclear'])));
    const tree = await mount({ speech: SPEECH });
    const all = texts(tree);
    expect(all).toContain('1. Who got it?');
    expect(all).toContain('take-p1');
    expect(all).toContain('Explain why');
    expect(all).toContain('på fredag rullet vi');
    expect(all).toContain(`${T}.criterionTwice`);
    expect(all).toContain(`${T}.unclearBody`);
    expect(all).toContain(`${T}.rulesSooner`);
    expect(mockNames).toHaveBeenCalledWith('nb', 'en');
    expect(shown).toHaveBeenLastCalledWith({ takes: true, redo: true });
    await press(tree, `${T}.trainPronunciation`);
    expect(mockTrain).toHaveBeenCalledWith();
  });

  it('«I said something else» and «I disagree» replace the review with the server’s answer', async () => {
    const ready = review(['reviewed']);
    mockGetAttemptKey.mockResolvedValue(read(ready));
    mockSendDispute.mockResolvedValue({
      ok: true,
      advisory: { ...ready, remarks: [{ ...ready.remarks[0], disputed: true }] },
    });
    const tree = await mount({ speech: SPEECH });
    await press(tree, `${T}.saidOther`);
    expect(mockSendDispute).toHaveBeenCalledWith('ex-1', 'att-1', 'remarks', 0, true);
    expect(texts(tree)).toContain(`${T}.withdrawn`);
    expect(texts(tree)).not.toContain(`${T}.rulesSooner`);

    mockSendDispute.mockResolvedValue({ ok: false, reason: 'failed' });
    await press(tree, `${T}.disagree`);
    expect(mockSendDispute).toHaveBeenLastCalledWith('ex-1', 'att-1', 'speech-marks', 0, true);
    expect(texts(tree)).toContain(`${T}.disputeFailed`);
  });

  it('nothing made out: no marks, «record again», the rating still offered', async () => {
    mockGetAttemptKey.mockResolvedValue(read(review(['unclear', 'unclear'])));
    const tree = await mount({ speech: SPEECH });
    expect(texts(tree)).toContain(`${T}.notMadeOutTitle`);
    expect(texts(tree)).not.toContain(`${T}.points`);
    expect(texts(tree)).toContain('exerciseRunner.selfReview.ratingGood');
    expect(shown).toHaveBeenLastCalledWith({ takes: false, redo: true });
    await press(tree, `${T}.recordAgain`);
    expect(redo).toHaveBeenCalled();
  });

  it('the month’s reviews are spent: the day they come back', async () => {
    mockGetAttemptKey.mockResolvedValue(
      read({
        status: 'unavailable',
        suggestedRating: null,
        comment: null,
        remarks: [],
        marks: null,
        speech: null,
        speechMarks: [],
        availableAt: '2027-01-14T00:00:00Z',
      }),
    );
    const tree = await mount({ speech: SPEECH });
    expect(texts(tree)).toContain(`${T}.spentBody`);
    expect(shown).toHaveBeenLastCalledWith({ takes: false, redo: false });
  });
});
