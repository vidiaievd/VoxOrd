import React from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { lightColors } from '../../theme/colors';
import type { ExerciseBodyProps, FooterAction } from './ExerciseBody';
import { WordBankGapFillBody } from './WordBankGapFillBody';

/**
 * «Husker du?» as the owner asked for it (platform plan 903): check at any moment, wrong and
 * empty gaps red, the note behind a button, the answers put into the gaps, nothing lost on leaving.
 */

const mockKept = new Map<string, unknown>();
const mockRecent = jest.fn();
const mockReveal = jest.fn();
jest.mock('../../api/exercises', () => ({
  recentAttempts: (...args: unknown[]) => mockRecent(...args),
  revealAnswers: (...args: unknown[]) => mockReveal(...args),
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

const gap = (gapKey: string, label: string) => ({ kind: 'gap', gapKey, label, before: '', after: '' });
const DISPLAY = {
  id: 'ex-1',
  templateCode: 'word_bank_gap_fill',
  targetLanguage: 'nb',
  content: {
    sentences: [
      { id: 's1', tokens: [{ kind: 'text', text: 'Jeg er' }, gap('s1#2', 'G1')], hint: 'u…' },
      { id: 's2', tokens: [{ kind: 'text', text: 'Jeg trenger en' }, gap('s2#3', 'G2')] },
    ],
    bank: null,
    settings: { input: 'free' },
  },
} as unknown as ExerciseBodyProps['display'];

const verdict = (first: boolean, second: boolean) => ({
  attemptId: 'at-1',
  correct: first && second,
  score: 50,
  requiresReview: false,
  feedback: { summary: '' },
  details: {
    gaps: [
      { gapKey: 's1#2', correct: first, filled: true, explanation: first ? null : 'Helt uten krefter.' },
      { gapKey: 's2#3', correct: second, filled: second, explanation: second ? null : 'Å hvile litt.' },
    ],
  },
});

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
    checkTable: jest.fn(),
    finishTable: jest.fn(),
    openAttempt: jest.fn().mockResolvedValue('at-1'),
    adoptAttempt: jest.fn(),
    setFooterAction: (next: FooterAction | null) => {
      footer = next;
    },
    ...over,
  } as unknown as ExerciseBodyProps;
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<WordBankGapFillBody {...props} />);
  });
  trees.push(tree);
  const inputs = () => tree.root.findAllByType(TextInput);
  return {
    props,
    tree,
    footer: () => footer,
    inputs,
    border: (i: number) => StyleSheet.flatten(inputs()[i].props.style).borderColor,
    type: (i: number, text: string) => act(async () => inputs()[i].props.onChangeText(text)),
    press: (what: 'main' | 'secondary') =>
      act(async () => {
        if (what === 'main') footer!.onPress();
        else footer!.secondary!.onPress();
      }),
    texts: () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat().join('')),
    tap: (label: string) =>
      act(async () => {
        const node = tree.root.findAll(
          (n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((x) => x.props.children === label),
        );
        node[node.length - 1].props.onPress();
      }),
  };
}

beforeEach(() => {
  mockKept.clear();
  mockRecent.mockReset().mockResolvedValue([]);
  mockReveal.mockReset();
});

describe('WordBankGapFillBody', () => {
  it('checks with a gap left empty, marks wrong and empty red, and waits for a change', async () => {
    const h = await mount({ checkTable: jest.fn().mockResolvedValue(verdict(false, false)) });
    expect(h.footer()).toMatchObject({ disabled: true });
    expect(h.footer()?.secondary).toBeUndefined();

    await h.type(0, 'glad');
    expect(h.footer()?.disabled).toBe(false);
    await h.press('main');

    expect(h.props.checkTable).toHaveBeenCalledWith({ placements: [{ gapKey: 's1#2', word: 'glad' }] });
    expect(h.border(0)).toBe(lightColors.danger);
    expect(h.border(1)).toBe(lightColors.danger);
    expect(h.footer()?.disabled).toBe(true);
    expect(h.props.finishTable).not.toHaveBeenCalled();

    await h.type(0, 'utslitt');
    expect(h.border(0)).not.toBe(lightColors.danger);
    expect(h.footer()?.disabled).toBe(false);
  });

  it('keeps the note behind «Hint» until it is asked for', async () => {
    const h = await mount({ checkTable: jest.fn().mockResolvedValue(verdict(false, true)) });
    await h.type(0, 'glad');
    await h.type(1, 'pause');
    await h.press('main');
    expect(h.texts()).not.toContain('Helt uten krefter.');
    await h.tap('exerciseRunner.gapFill.showHint');
    expect(h.texts()).toContain('Helt uten krefter.');
  });

  it('puts the answers into the gaps and closes the item', async () => {
    mockReveal.mockResolvedValue({
      answers: [
        { gapKey: 's1#2', word: 'utslitt', why: 'Helt uten krefter.' },
        { gapKey: 's2#3', word: 'pause', why: null },
      ],
    });
    const closing = verdict(false, false);
    const h = await mount({ checkTable: jest.fn().mockResolvedValue(closing) });
    await h.type(0, 'glad');
    await h.press('main');
    await h.press('secondary');
    expect(h.texts()).toEqual(expect.arrayContaining(['utslitt', 'pause']));
    expect(h.texts()).not.toContain('Helt uten krefter.');
    expect(h.props.finishTable).toHaveBeenCalledWith(closing);
    expect(h.footer()).toBeNull();
  });

  it('closes by itself once every gap is right', async () => {
    const all = verdict(true, true);
    const h = await mount({ checkTable: jest.fn().mockResolvedValue(all) });
    await h.type(0, 'utslitt');
    await h.type(1, 'pause');
    await h.press('main');
    expect(h.props.finishTable).toHaveBeenCalledWith(all);
  });

  it('keeps the words when the learner leaves, and puts them back', async () => {
    const h = await mount();
    await h.type(0, 'utsl');
    await act(async () => h.tree.unmount());
    const back = await mount();
    expect(back.inputs()[0].props.value).toBe('utsl');
    expect(back.footer()?.disabled).toBe(false);
  });

  it('comes back to the last check with its marks and goes on with that attempt', async () => {
    mockRecent.mockResolvedValue([
      {
        id: 'at-7',
        status: 'SCORED',
        templateCode: 'word_bank_gap_fill',
        score: 50,
        submittedAt: '2026-12-30T10:00:00Z',
        submittedAnswer: { placements: [{ gapKey: 's1#2', word: 'glad' }] },
        validationDetails: verdict(false, false).details,
      },
    ]);
    mockKept.set('exercise-draft:ex-1', {
      savedAt: '2026-12-30T10:05:00Z',
      work: { values: { 's1#2': 'glad', 's2#3': 'pau' }, checked: { 's1#2': 'glad' } },
    });
    const h = await mount();
    expect(h.props.adoptAttempt).toHaveBeenCalledWith('at-7');
    expect(h.border(0)).toBe(lightColors.danger);
    expect(h.inputs()[1].props.value).toBe('pau');
    expect(h.footer()).toMatchObject({ disabled: false, secondary: expect.anything() });
  });
});
