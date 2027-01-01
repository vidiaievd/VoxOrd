import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { lightColors } from '../../theme/colors';
import type { ExerciseBodyProps, FooterAction } from './ExerciseBody';
import { ErrorCorrectionBody } from './ErrorCorrectionBody';

/** «Finn feilen» on one's own (platform plan 903): played like the gap-fill. */

const mockKept = new Map<string, unknown>();
const mockSelfCheck = jest.fn();
jest.mock('../../api/exercises', () => ({
  selfCheck: (...args: unknown[]) => mockSelfCheck(...args),
  isLocalAttempt: (id: string) => id.startsWith('offline:'),
}));
jest.mock('../../api/client', () => ({ ApiError: class extends Error {}, apiClient: {} }));
jest.mock('./PrecheckPanel', () => ({ PrecheckPanel: () => null }));
jest.mock('./usePrecheckRun', () => ({
  usePrecheckRun: () => ({ busy: false, result: null, error: null, closed: false, run: jest.fn() }),
}));

jest.mock('../../lib/swrCache', () => ({
  readCacheSnapshot: async (key: string) => mockKept.get(key) ?? null,
  writeCacheSnapshot: async (key: string, data: unknown) => void mockKept.set(key, JSON.parse(JSON.stringify(data))),
}));
jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) => (vars === undefined ? key : `${key} ${JSON.stringify(vars)}`),
    language: 'en',
  }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../theme/colors').lightColors }),
}));
jest.mock('../../hooks/useExerciseAudio', () => ({
  useExerciseAudio: () => ({ audio: { enabled: false }, segments: {}, gated: false }),
}));
jest.mock('./audio', () => ({
  AudioLockNote: () => null,
  AudioTranscript: () => null,
  ExerciseAudioPlayer: () => null,
}));

const DISPLAY = {
  id: 'ex-1',
  templateCode: 'error_correction',
  targetLanguage: 'nb',
  content: {
    mode: 'sentences',
    items: [
      { id: 'a', wrong: 'Han er er glad.' },
      { id: 'b', wrong: 'Hun er lei av mamma jobber.', hint: 'Et lite ord mangler.' },
    ],
  },
} as unknown as ExerciseBodyProps['display'];

const said = (a: number, b: number) => ({
  checksLeft: 28,
  fixedCount: a + b,
  spanCount: 2,
  items: [
    { itemId: 'a', fixedCount: a, spanCount: 1, strayEdits: 0 },
    { itemId: 'b', fixedCount: b, spanCount: 1, strayEdits: 0 },
  ],
});

const KEY = {
  templateCode: 'error_correction',
  items: [
    { id: 'a', wrong: 'Han er er glad.', corrected: 'Han er glad.', alternatives: [], fixes: [] },
    {
      id: 'b',
      wrong: 'Hun er lei av mamma jobber.',
      corrected: 'Hun er lei av at mamma jobber.',
      alternatives: [],
      fixes: [{ wrong: '', fix: 'at', type: 'missing', note: 'Etter «av» må «at» stå.' }],
    },
  ],
};

/** Every tree is taken down, so a draft it had pending is not written into the next test. */
const trees: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => act(async () => trees.splice(0).forEach((tree) => tree.unmount())));

async function mount(over: Partial<ExerciseBodyProps> = {}) {
  let footer: FooterAction | null = null;
  const props = {
    display: DISPLAY,
    phase: 'answering',
    disabled: false,
    verdict: null,
    onAnswerChange: jest.fn(),
    openAttempt: jest.fn().mockResolvedValue('at-1'),
    checkTable: jest.fn(),
    finishTable: jest.fn(),
    schoolLearner: false,
    precheckAvailable: false,
    setFooterAction: (next: FooterAction | null) => {
      footer = next;
    },
    ...over,
  } as unknown as ExerciseBodyProps;
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<ErrorCorrectionBody {...props} />);
  });
  trees.push(tree);
  const word = (text: string) =>
    tree.root
      .findAllByType(TouchableOpacity)
      .filter((n) => n.props.accessibilityLabel === `exerciseRunner.errorCorrection.wordLabel {"text":"${text}"}`);
  const button = (label: string) =>
    tree.root
      .findAllByType(TouchableOpacity)
      .find((n) => n.findAllByType(Text).some((x) => x.props.children === label))!;
  return {
    props,
    tree,
    footer: () => footer,
    rewrite: async (text: string, nth: number, next: string) => {
      await act(async () => word(text)[nth].props.onPress());
      await act(async () => tree.root.findByType(TextInput).props.onChangeText(next));
      await act(async () => button('exerciseRunner.errorCorrection.done').props.onPress());
    },
    check: () => act(async () => footer!.onPress()),
    texts: () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat().join('')),
    reds: () =>
      tree.root.findAll(
        (n) => typeof n.type === 'string' && StyleSheet.flatten(n.props.style ?? {})?.borderColor === lightColors.danger,
      ).length,
    update: (more: Partial<ExerciseBodyProps>) =>
      act(async () => tree.update(<ErrorCorrectionBody {...props} {...more} />)),
  };
}

beforeEach(() => {
  mockKept.clear();
  mockSelfCheck.mockReset();
});

describe('ErrorCorrectionBody on one\'s own', () => {
  it('checks from the footer, marks the sentences with a mistake left red until they change', async () => {
    mockSelfCheck.mockResolvedValue(said(0, 0));
    const h = await mount();
    expect(h.footer()).toMatchObject({ label: 'exerciseRunner.check', disabled: true });
    await h.rewrite('glad.', 0, 'sur.');
    expect(h.footer()?.disabled).toBe(false);
    await h.check();
    const both = h.reds();
    expect(both).toBeGreaterThan(0);
    expect(h.footer()).toMatchObject({
      disabled: true,
      secondary: { label: 'exerciseRunner.gapFill.showAnswers' },
    });
    await h.rewrite('glad.', 0, 'glad.');
    expect(h.reds()).toBeLessThan(both);
    expect(h.footer()?.disabled).toBe(true);
    await h.rewrite('er', 1, '');
    expect(h.footer()?.disabled).toBe(false);
  });

  it('hands the work in by itself once every mistake is corrected', async () => {
    mockSelfCheck.mockResolvedValue(said(1, 1));
    const verdict = { attemptId: 'at-1', correct: true };
    const h = await mount({ checkTable: jest.fn().mockResolvedValue(verdict) });
    await h.rewrite('er', 1, '');
    await h.check();
    expect(h.props.finishTable).toHaveBeenCalledWith(verdict);
  });

  it('writes the right sentence over the faulty one, the note behind a button', async () => {
    const h = await mount();
    await h.rewrite('er', 1, '');
    await h.update({ disabled: true, verdict: { attemptId: 'at-1', correct: false, key: KEY } as never });
    // The first sentence is the learner's own and right; the second shows the word that was missing.
    expect(h.texts()).toContain('at');
    expect(h.texts()).not.toContain('Etter «av» må «at» stå.');
    expect(h.texts()).toContain('exerciseRunner.gapFill.showWhy');
    expect(mockKept.get('exercise-draft:ex-1') ?? null).toBeNull();
  });

  it('keeps the corrections when the learner leaves', async () => {
    const h = await mount();
    await h.rewrite('glad.', 0, 'sur.');
    await act(async () => h.tree.unmount());
    const back = await mount();
    expect(back.texts()).toContain(' sur.');
  });

  it('leaves the footer to the hand-in at a school', async () => {
    const h = await mount({ schoolLearner: true });
    await h.rewrite('glad.', 0, 'sur.');
    expect(h.footer()).toBeNull();
  });
});
