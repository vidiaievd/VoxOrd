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

/** A month of «Check» spent is told once, at the refusal (platform plan 91, phase 1a, point 7). */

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

async function mount() {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <RunnerPrecheck exerciseId="ex-1" answer={{ text: 'Hei' }} disabled={false} openAttempt={async () => 'att-1'} />,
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

it('a mark from an earlier month leaves the button', async () => {
  mockData.set('precheck.spentMonth', '2000-01');
  const tree = await mount();
  expect(checkButton(tree)).toBeDefined();
});
