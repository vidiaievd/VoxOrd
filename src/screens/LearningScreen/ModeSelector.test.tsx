import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../providers/ThemeProvider';
import type { Deck } from '../../repositories/DeckRepository';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => {
    const { View: MockView } = require('react-native');
    return <MockView>{children}</MockView>;
  },
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../hooks/useDeepSessionCooldown', () => ({
  useDeepSessionCooldown: () => ({ isOnCooldown: false, remainingLabel: '' }),
}));
let mockFresh: Deck | null = null;
jest.mock('../../lib/decks', () => ({ loadDeck: async () => mockFresh }));

import { ModeSelector } from './ModeSelector';

/** A platform set's page: «Повторити · N» by the server's schedule (1.8-162, Г). */
const deck = (over: Partial<Deck>): Deck => ({
  id: 1,
  title: '1A — Stillingsannonsen',
  icon: 'book',
  level: 'A2',
  groupId: null,
  totalWords: 5,
  learnedWords: 1,
  newWords: 2,
  repeatWords: 2,
  isFavorite: false,
  status: 'new' as Deck['status'],
  languageCode: 'nb',
  sortOrder: 0,
  schedule: 'server',
  nextDueAt: null,
  isMyWords: false,
  ...over,
});

async function render(given: Deck, onSelectMode = jest.fn()) {
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <ThemeProvider>
        <ModeSelector deck={given} onSelectMode={onSelectMode} onBack={jest.fn()} />
      </ThemeProvider>,
    );
  });
  return tree;
}

const texts = (tree: renderer.ReactTestRenderer) =>
  tree.root
    .findAll(node => typeof node.props.children === 'string')
    .map(node => node.props.children as string);

const pressableWith = (tree: renderer.ReactTestRenderer, text: string) =>
  tree.root.find(
    node =>
      typeof node.props.onPress === 'function' &&
      node.findAll(child => child.props.children === text).length > 0,
  );

beforeEach(() => {
  mockFresh = null;
});

describe('ModeSelector — a platform set', () => {
  it('opens its own review with the server\'s count first', async () => {
    const onSelectMode = jest.fn();
    const given = deck({});
    const tree = await render(given, onSelectMode);
    const label = texts(tree).find(text => text.includes('2') && /Review|Повтор/.test(text))!;
    expect(label).toBeDefined();
    act(() => pressableWith(tree, label).props.onPress());
    expect(onSelectMode).toHaveBeenCalledWith('review', expect.objectContaining({ id: 1 }));
    // The rest is free practice and says so.
    expect(texts(tree).some(text => /schedule|розклад|расписание/.test(text))).toBe(true);
  });

  it('with nothing waiting, the row is off and names the next one', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 30, 0, 0);
    const tree = await render(deck({ repeatWords: 0, nextDueAt: tomorrow.getTime() }));
    const all = texts(tree);
    expect(all.some(text => text.includes('09:30'))).toBe(true);
    const row = tree.root.find(node => node.props.accessibilityState?.disabled === true);
    expect(row.props.disabled).toBe(true);
  });

  it('reads the set afresh — coming back from a session, the figures are new', async () => {
    mockFresh = deck({ repeatWords: 0, nextDueAt: null });
    const tree = await render(deck({ repeatWords: 2 }));
    expect(tree.root.findAll(node => node.props.accessibilityState?.disabled === true)).not.toHaveLength(0);
  });
});

describe('ModeSelector — a set of one\'s own words', () => {
  it('has no review row and no free-practice note', async () => {
    const tree = await render(deck({ schedule: 'local' }));
    expect(texts(tree).some(text => /schedule|розклад|расписание/.test(text))).toBe(false);
  });
});
