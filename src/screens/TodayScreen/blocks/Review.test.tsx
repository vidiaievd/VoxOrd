import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../../providers/ThemeProvider';
import type { DueCount } from '../../../hooks/useDueCount';
import { Review } from './Review';

jest.mock('../../../hooks/useSettings', () => ({ useSettings: () => ({ theme: 'dark', uiLanguage: 'ru' }) }));
const mockGetDueCards = jest.fn();
jest.mock('../../../api/srs', () => ({ getDueCards: (...a: unknown[]) => mockGetDueCards(...a) }));

function render(el: React.ReactElement) {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<ThemeProvider>{el}</ThemeProvider>);
  });
  return tree;
}

const texts = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);

const offline = (words: number, exercises: number): DueCount => ({
  count: words + exercises,
  fromReplica: true,
  status: 'loaded',
  reviewedToday: null,
  refresh: async () => {},
  split: { words, exercises },
});

const startButton = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAll((n) => n.props.label === 'Начать' && typeof n.props.onPress === 'function')[0];

// Platform plan 91, 1.8-75: offline the block reads the phone's copy of every card.
describe('Review block offline', () => {
  beforeEach(() => mockGetDueCards.mockReset());

  it('splits the count into words and exercises from the copy, asking the server nothing', () => {
    const tree = render(<Review due={offline(16, 22)} onOpenPractice={jest.fn()} onStart={jest.fn()} />);

    expect(tree.root.findAll((n) => n.props.children === 38).length).toBeGreaterThan(0);
    expect(texts(tree).some((s) => s.includes('16') && s.includes('22'))).toBe(true);
    expect(mockGetDueCards).not.toHaveBeenCalled();
  });

  it('starts the word session when words are due', () => {
    const onStart = jest.fn();
    const onOpenPractice = jest.fn();
    const tree = render(<Review due={offline(2, 3)} onOpenPractice={onOpenPractice} onStart={onStart} />);

    act(() => startButton(tree).props.onPress());

    expect(onStart).toHaveBeenCalled();
    expect(onOpenPractice).not.toHaveBeenCalled();
  });

  it('opens Practice, not an empty session, when only exercises are due', () => {
    const onStart = jest.fn();
    const onOpenPractice = jest.fn();
    const tree = render(<Review due={offline(0, 3)} onOpenPractice={onOpenPractice} onStart={onStart} />);

    act(() => startButton(tree).props.onPress());

    expect(onOpenPractice).toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
  });
});
