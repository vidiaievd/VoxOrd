const mockData = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async (k: string) => mockData.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mockData.set(k, v);
    },
  }),
}));

import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { resetPrecheckMonth } from '../../store/precheckMonthStore';
import { RunnerPrecheck } from './RunnerPrecheck';

/** Spent «Check»s are told once, at the refusal (platform plan 91, phase 1a, point 7; plan 96, step 5). */

const mockCheckAttempt = jest.fn();
jest.mock('../../api/precheck', () => ({
  ...jest.requireActual('../../api/precheck'),
  checkAttempt: (...a: unknown[]) => mockCheckAttempt(...a),
}));
jest.mock('../../api/srs', () => ({ addReachedAtom: jest.fn() }));

jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));

jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../theme/colors').lightColors }),
}));

const SPENT = {
  courseId: null,
  selfCheck: null,
  ai: { status: 'refused', reason: 'learner_limit' },
  feedback: null,
  reading: null,
  remaining: { exercise: 2, learnerChecksApprox: 0 },
};

async function mount(ownPlan = false) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <RunnerPrecheck
        exerciseId="ex-1"
        answer={{ text: 'Hei' }}
        disabled={false}
        openAttempt={async () => 'att-1'}
        ownPlan={ownPlan}
      />,
    );
  });
  return tree;
}

const checkButton = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root.findAll(n => n.type === TouchableOpacity && n.props.accessibilityLabel === 'exerciseRunner.precheck.button')[0];

const texts = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(n => ([] as unknown[]).concat(n.props.children).join(''));

beforeEach(() => {
  mockData.clear();
  resetPrecheckMonth();
  mockCheckAttempt.mockReset();
});

it('the refusal is told under this exercise; the next one draws no button', async () => {
  mockCheckAttempt.mockResolvedValue(SPENT);
  const first = await mount();
  await act(async () => {
    checkButton(first).props.onPress();
  });
  expect(texts(first)).toContain('exerciseRunner.precheck.line.learnerLimit');
  act(() => first.unmount());

  const next = await mount();
  expect(checkButton(next)).toBeUndefined();
});

// Platform plan 91, 1.8-67 (the web's 1.8-15): a 25-second check showed only a spinning icon.
it('says the model is reading while the check runs, and stops when it is back', async () => {
  let answer: (v: unknown) => void = () => {};
  mockCheckAttempt.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
  const tree = await mount();
  await act(async () => {
    checkButton(tree).props.onPress();
  });
  expect(texts(tree)).toContain('exerciseRunner.precheck.busy');

  await act(async () => {
    answer(SPENT);
  });
  expect(texts(tree)).not.toContain('exerciseRunner.precheck.busy');
});

it('a mark from an earlier month leaves the button', async () => {
  mockData.set('precheck.spentMonth', '2000-01');
  const tree = await mount();
  expect(checkButton(tree)).toBeDefined();
});

describe('own plan — spent until its period ends (platform plan 96, step 5)', () => {
  const PLAN_SPENT = { ...SPENT, ai: { status: 'refused', reason: 'pool_empty', periodEnd: '2999-01-01T00:00:00Z' } };

  it("the plan's line once; no button anywhere until the period end, across months", async () => {
    mockCheckAttempt.mockResolvedValue(PLAN_SPENT);
    const first = await mount(true);
    await act(async () => {
      checkButton(first).props.onPress();
    });
    expect(texts(first)).toContain('exerciseRunner.precheck.line.planEmpty');
    expect(mockData.get('precheck.spentMonth')).toBe('{"until":"2999-01-01T00:00:00Z"}');
    act(() => first.unmount());

    const next = await mount(true);
    expect(checkButton(next)).toBeUndefined();
  });

  it('after the period end the button comes back', async () => {
    mockData.set('precheck.spentMonth', '{"until":"2000-01-01T00:00:00Z"}');
    const tree = await mount(true);
    expect(checkButton(tree)).toBeDefined();
  });

  it("a school's spent pool: its line, no mark, the next exercise keeps the button", async () => {
    mockCheckAttempt.mockResolvedValue(PLAN_SPENT);
    const first = await mount(false);
    await act(async () => {
      checkButton(first).props.onPress();
    });
    expect(texts(first)).toContain('exerciseRunner.precheck.line.poolEmpty');
    expect(mockData.has('precheck.spentMonth')).toBe(false);
    act(() => first.unmount());

    const next = await mount(false);
    expect(checkButton(next)).toBeDefined();
  });
});
