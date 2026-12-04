import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { ExerciseDisplay } from '../../api/types';
import type { ExerciseBodyProps, FooterAction } from './ExerciseBody';
import { ShortAnswerBody } from './ShortAnswerBody';

/**
 * A short_answer set of a learner on their own speaks of no teacher (platform plan 91, finding
 * 1.8-67; the web's 1.8-18): the author's `teacherReview` is a school's setting.
 */

const mockFindOpenAttempt = jest.fn();
jest.mock('../../api/exercises', () => ({
  findOpenAttempt: (...a: unknown[]) => mockFindOpenAttempt(...a),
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

jest.mock('../../providers/ModalProvider', () => ({ useModal: () => ({ show: jest.fn() }) }));

jest.mock('../../hooks/useExerciseAudio', () => ({
  useExerciseAudio: () => ({
    audio: { enabled: false, settings: { layout: 'top', transcriptWhen: 'never' } },
    segments: {},
    gated: false,
  }),
}));

jest.mock('./audio', () => ({
  AudioGateScreen: () => null,
  AudioLockNote: () => null,
  AudioSegmentButton: () => null,
  AudioTranscript: () => null,
  ExerciseAudioPlayer: () => null,
}));

jest.mock('./RunnerPrecheck', () => ({ RunnerPrecheck: () => null }));
jest.mock('./PassageMarkdown', () => ({ PassageMarkdown: () => null }));

const display: ExerciseDisplay = {
  id: 'ex-1',
  templateCode: 'short_answer',
  targetLanguage: 'nb',
  content: {
    instruction: 'Svar kort.',
    questions: [{ id: 'q1', kind: 'detail', prompt: 'Hvor bor Kari?' }],
    settings: { teacherReview: 'flagged' },
  },
} as unknown as ExerciseDisplay;

async function mount(schoolLearner: boolean) {
  mockFindOpenAttempt.mockResolvedValue(null);
  const footer: { current: FooterAction | null } = { current: null };
  const props: ExerciseBodyProps = {
    display,
    phase: 'answering',
    disabled: false,
    verdict: null,
    onAnswerChange: jest.fn(),
    answerQuestion: jest.fn().mockResolvedValue({
      result: { questionId: 'q1', verdict: 'partial', covered: 1, total: 2 },
    }),
    checkRow: jest.fn(),
    checkTable: jest.fn(),
    finishTable: jest.fn(),
    openAttempt: jest.fn(),
    setFooterAction: (a: FooterAction | null) => {
      footer.current = a;
    },
    schoolLearner,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(<ShortAnswerBody {...props} />);
  });
  // Write an answer and hand it in through the footer, as the runner does.
  const input = renderer.root.findAll(n => typeof n.props.onChangeText === 'function')[0];
  await act(async () => {
    input.props.onChangeText('Kari bor i Oslo.');
  });
  await act(async () => {
    await footer.current?.onPress();
  });
  const texts = renderer.root
    .findAllByType(Text)
    .map(n => [n.props.children].flat().join(''));
  return { texts, footer: footer.current };
}

describe('ShortAnswerBody — whose work it is', () => {
  it('on one’s own names no teacher and ends on «Done»', async () => {
    const m = await mount(false);
    expect(m.texts).not.toContain('exerciseRunner.shortAnswer.routing');
    expect(m.texts).not.toContain('exerciseRunner.shortAnswer.routingIfUnclear');
    expect(m.footer?.label).toBe('exerciseRunner.shortAnswer.finishOwn');
  });

  it('at a school keeps the author’s routing line and «Send for checking»', async () => {
    const m = await mount(true);
    expect(m.texts).toContain('exerciseRunner.shortAnswer.routing');
    expect(m.footer?.label).toBe('exerciseRunner.shortAnswer.last');
  });
});
