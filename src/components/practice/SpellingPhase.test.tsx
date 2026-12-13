import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ScrollView, Text } from 'react-native';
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
 * 1.8-82: under targetSdk 36's edge-to-edge the phone reports the keyboard's height wrong, so
 * no avoiding view kept «Don't remember» / «Check» above it. While the keyboard is up they
 * stand under the field, inside the scroll; with it down they are back in the footer.
 */
describe('SpellingPhase', () => {
  afterEach(() => {
    mockKeyboardShown = false;
  });

  const buttonsIn = (node: renderer.ReactTestInstance) =>
    node
      .findAll(n => typeof n.type === 'string' && n.props.accessibilityRole === 'button')
      .map(n => n.props.accessibilityLabel);

  it('puts the actions under the field while the keyboard is up', () => {
    mockKeyboardShown = true;
    const tree = render('nb');
    const scroll = tree.root.findByType(ScrollView);
    expect(buttonsIn(scroll)).toEqual(expect.arrayContaining(['Не помню', 'Проверить']));
    expect(buttonsIn(tree.root).filter(l => l === 'Проверить')).toHaveLength(1);
  });

  it('keeps the actions in the footer once the keyboard is down', () => {
    const tree = render('nb');
    expect(buttonsIn(tree.root.findByType(ScrollView))).not.toContain('Проверить');
    expect(buttonsIn(tree.root)).toEqual(expect.arrayContaining(['Не помню', 'Проверить']));
  });

  it('names Norwegian and offers its letters for a Norwegian deck', () => {
    const shown = texts(render('nb'));
    expect(shown.some(s => /норвеж/i.test(s))).toBe(true);
    expect(shown).toEqual(expect.arrayContaining(['æ', 'ø', 'å']));
  });
});
