import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../providers/ThemeProvider';

jest.mock('../../hooks/useReviewQueue', () => ({ useReviewQueue: () => 0 }));
jest.mock('../../repositories/DeepSessionRepository', () => ({
  deepSessionRepository: { loadWordsByIds: async () => [] },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { SessionSummary, returningSoonCount } from './SessionSummary';

/** The summary's next round and its lines (platform plan 91, 1.8-162, Б–В). */
async function render(props: Partial<React.ComponentProps<typeof SessionSummary>>) {
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <ThemeProvider>
        <SessionSummary
          submitted={[]}
          ungradedCount={0}
          byPhase={[]}
          elapsedMs={0}
          onDone={jest.fn()}
          {...props}
        />
      </ThemeProvider>,
    );
  });
  return tree;
}

const texts = (tree: renderer.ReactTestRenderer) =>
  tree.root
    .findAll(node => typeof node.props.children === 'string')
    .map(node => node.props.children as string);

describe('SessionSummary — the next round', () => {
  it('offers «continue» while words are still waiting, and runs it', async () => {
    const onContinue = jest.fn();
    const tree = await render({ remaining: 7, onContinue });
    const label = texts(tree).find(text => text.includes('7'));
    expect(label).toBeDefined();
    const button = tree.root.find(
      node => typeof node.props.onPress === 'function' && node.props.label === label,
    );
    act(() => button.props.onPress());
    expect(onContinue).toHaveBeenCalled();
  });

  it('says only «done» when nothing is left or the queue is still being read', async () => {
    for (const remaining of [0, null]) {
      const tree = await render({ remaining, onContinue: jest.fn() });
      const buttons = tree.root.findAll(
        node => typeof node.props.onPress === 'function' && typeof node.props.label === 'string',
      );
      expect(new Set(buttons.map(b => b.props.label)).size).toBe(1);
    }
  });

  it('names the words in learning steps apart from the debt', async () => {
    const now = Date.now();
    const tree = await render({
      submitted: [
        { wordId: 1, rating: 'AGAIN', dueAt: now + 60_000 },
        { wordId: 2, rating: 'GOOD', dueAt: now + 3 * 86_400_000 },
      ],
    });
    expect(texts(tree).some(text => /1/.test(text) && /min|хвил|мин/i.test(text))).toBe(true);
  });
});

describe('returningSoonCount', () => {
  it('counts rated words back within the hour', () => {
    const now = 1_000_000;
    expect(
      returningSoonCount(
        [
          { dueAt: now + 60_000 },
          { dueAt: now + 10 * 60_000 },
          { dueAt: now + 2 * 3_600_000 },
          { dueAt: null },
          { dueAt: now - 1 },
        ],
        now,
      ),
    ).toBe(2);
  });
});
