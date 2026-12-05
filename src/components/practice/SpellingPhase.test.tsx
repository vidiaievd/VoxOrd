import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { KeyboardAvoidingView, Text } from 'react-native';
import { ThemeProvider } from '../../providers/ThemeProvider';
import { SpellingPhase } from './SpellingPhase';

jest.mock('../../hooks/useSettings', () => ({
  useSettings: () => ({ theme: 'dark', uiLanguage: 'ru' }),
}));
// The other phases' hooks pull native modules; this one needs only the session report.
jest.mock('./ChoicePhase', () => ({ useReportSession: () => undefined }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }),
}));
jest.mock('../../hooks/useAutoAdvance', () => ({ useAutoAdvance: () => undefined }));

let mockKeyboardShown = false;
jest.mock('../../hooks/useKeyboardShown', () => ({
  useKeyboardShown: () => mockKeyboardShown,
}));

jest.mock('../../hooks/useSpelling', () => ({
  useSpelling: () => ({
    state: {
      questions: [{ wordId: 1, word: 'hus', translation: 'дом', hint: 'h…' }],
      currentIndex: 0,
      input: '',
      isAnswered: false,
      isCorrect: null,
      isSkipped: false,
      correctCount: 0,
      skippedCount: 0,
      mistakeCount: 0,
      showHint: false,
      showSkip: true,
      isRevealed: false,
      wasTypo: false,
      isComplete: false,
      totalWords: 1,
    },
    isLoading: false,
    sessionId: null,
    setInput: jest.fn(),
    submit: jest.fn(),
    skip: jest.fn(),
    next: jest.fn(),
  }),
}));

function render(languageCode: string | undefined) {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <ThemeProvider>
        <SpellingPhase
          deckId={1}
          languageCode={languageCode as string}
          wordIds={[1]}
          tracking={{ onAnswer: jest.fn() }}
          onDone={jest.fn()}
        />
      </ThemeProvider>,
    );
  });
  return tree;
}

const texts = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(n => [].concat(n.props.children).join(''));

/**
 * 1.8-82: with `height` on Android the footer («Don't remember» / «Check») sat under the
 * keyboard and stayed off screen after it closed. The view pads by the keyboard's overlap,
 * as the exercise runner does, and only while the keyboard is up.
 */
describe('SpellingPhase', () => {
  afterEach(() => {
    mockKeyboardShown = false;
  });

  it('pads above the keyboard while it is up', () => {
    mockKeyboardShown = true;
    const view = render('nb').root.findByType(KeyboardAvoidingView);
    expect(view.props.behavior).toBe('padding');
    expect(view.props.enabled).toBe(true);
  });

  it('gives the space back once the keyboard is down', () => {
    const view = render('nb').root.findByType(KeyboardAvoidingView);
    expect(view.props.enabled).toBe(false);
  });

  it('names Norwegian and offers its letters for a Norwegian deck', () => {
    const shown = texts(render('nb'));
    expect(shown.some(s => /норвеж/i.test(s))).toBe(true);
    expect(shown).toEqual(expect.arrayContaining(['æ', 'ø', 'å']));
  });
});
