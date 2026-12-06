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
const mockTakePlusHint = jest.fn();
const mockClosePlusHint = jest.fn();
let mockFreePlan = false;

jest.mock('../../api/learnerKey', () => ({
  ...jest.requireActual('../../api/learnerKey'),
  getAttemptKey: (...a: unknown[]) => mockGetAttemptKey(...a),
  sendSelfRating: (...a: unknown[]) => mockSendSelfRating(...a),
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
      { itemId: 'i1', sentenceIndex: 0, aspect: 'grammar', fragment: 'bo', comment: 'Present tense.', suggestion: 'bor' },
    ],
    marks: null,
  };
  const PENDING = { status: 'pending', suggestedRating: null, comment: null, remarks: [], marks: null };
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
