import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { TrainerReference } from '../../api/pronunciationTrainer';
import { getSessionWordReference } from '../../api/soundSession';
import { ClipButtons } from './ClipButtons';
import { resetWordClips, useWordClips } from './useWordClips';

jest.mock('../../api/soundSession', () => ({ getSessionWordReference: jest.fn() }));
jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, string>) => (vars?.word ? `${key}:${vars.word}` : key),
    language: 'uk',
  }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));
const mockPlay = jest.fn();
jest.mock('../../hooks/useClipPlayer', () => ({ useClipPlayer: () => ({ play: mockPlay }) }));

const reference = getSessionWordReference as jest.MockedFunction<typeof getSessionWordReference>;

const ok = (word: string): TrainerReference => ({
  status: 'ok',
  word,
  clipUrl: `https://s3/alone-${word}`,
  durationMs: 500,
  peaks: [],
  sounds: null,
  tone: null,
});

function Harness({ attemptId, words }: { attemptId: string | null; words: string[] }) {
  const wordClips = useWordClips(attemptId, words);
  return (
    <ClipButtons clips={words.map(w => ({ word: w, url: `https://s3/frame-${w}`, mimeType: 'audio/mpeg' }))} wordClips={wordClips} />
  );
}

async function mount(words: string[], attemptId: string | null = 'a1') {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<Harness attemptId={attemptId} words={words} />);
  });
  return tree;
}

/** The outermost element with that label: a button's inner layers carry the same props. */
const byLabel = (tree: ReactTestRenderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function', { deep: false });

// Platform plan 91, П-23 (OQ-143 (б)): «Слово» beside the frame — the word alone.
describe('ClipButtons + useWordClips', () => {
  beforeEach(() => {
    resetWordClips();
    reference.mockReset();
    mockPlay.mockReset();
  });

  it('a word with a reference: «Слово» beside the frame plays the word alone', async () => {
    reference.mockResolvedValue(ok('kino'));
    const tree = await mount(['kino']);
    expect(reference).toHaveBeenCalledWith('a1', 'kino');
    const alone = byLabel(tree, 'soundSession.step.wordAloneA11y:kino');
    expect(alone).toHaveLength(1);
    act(() => alone[0]!.props.onPress());
    expect(mockPlay).toHaveBeenCalledWith({ id: 'alone:kino', url: 'https://s3/alone-kino' });
    // The frame keeps its own button.
    expect(byLabel(tree, 'soundSession.step.listen: kino')).toHaveLength(1);
  });

  it('`none` or a failed read: no «Слово», the frame stays', async () => {
    reference.mockImplementation(async (_a, w) =>
      w === 'fisken' ? { status: 'none', word: w, reason: 'tone_mismatch', tone: 1 } : Promise.reject(new Error('503')),
    );
    const tree = await mount(['fisken', 'fiske']);
    expect(byLabel(tree, 'soundSession.step.wordAloneA11y:fisken')).toHaveLength(0);
    expect(byLabel(tree, 'soundSession.step.wordAloneA11y:fiske')).toHaveLength(0);
    expect(byLabel(tree, 'soundSession.step.listen: fisken')).toHaveLength(1);
  });

  it('a pair: each word its own «Слово»; asked once per session, a failure asked again', async () => {
    reference.mockImplementationOnce(async () => ok('fisken')).mockImplementationOnce(async () => {
      throw new Error('503');
    });
    let tree = await mount(['fisken', 'fiske']);
    expect(byLabel(tree, 'soundSession.step.wordAloneA11y:fisken')).toHaveLength(1);
    expect(byLabel(tree, 'soundSession.step.wordAloneA11y:fiske')).toHaveLength(0);

    reference.mockResolvedValue(ok('fiske'));
    tree = await mount(['fisken', 'fiske']);
    expect(reference).toHaveBeenCalledTimes(3);
    expect(byLabel(tree, 'soundSession.step.wordAloneA11y:fiske')).toHaveLength(1);
  });

  it('no session yet: nothing asked', async () => {
    await mount(['kino'], null);
    expect(reference).not.toHaveBeenCalled();
  });

  // Platform plan 91, Ф5 / F1 and Ф4 / F3б: a sound is said alone, «Slowly» slows the word alone.
  it('a clip of the word alone has no «Слово» beside it; «Slowly» slows the clip itself', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ClipButtons
          clips={[{ word: 'kino', url: 'https://s3/alone-kino', mimeType: 'audio/mpeg' }]}
          framed={false}
          slowAllowed
        />,
      );
    });
    expect(byLabel(tree, 'soundSession.step.wordAloneA11y:kino')).toHaveLength(0);
    const slow = byLabel(tree, 'soundSession.step.slowA11y:kino');
    expect(slow).toHaveLength(1);
    act(() => slow[0]!.props.onPress());
    expect(mockPlay).toHaveBeenCalledWith({ id: 'slow:kino', url: 'https://s3/alone-kino', speed: 0.75 });
  });

  it('a framed step slows the word alone, not the frame; no «Slowly» where speed is the lesson', async () => {
    reference.mockResolvedValue(ok('jente'));
    const render = async (slowAllowed: boolean) => {
      let tree!: ReactTestRenderer.ReactTestRenderer;
      function Framed() {
        const wordClips = useWordClips('a1', ['jente']);
        return (
          <ClipButtons
            clips={[{ word: 'jente', url: 'https://s3/frame-jente', mimeType: 'audio/mpeg' }]}
            wordClips={wordClips}
            slowAllowed={slowAllowed}
          />
        );
      }
      await act(async () => {
        tree = ReactTestRenderer.create(<Framed />);
      });
      return tree;
    };
    const on = await render(true);
    act(() => byLabel(on, 'soundSession.step.slowA11y:jente')[0]!.props.onPress());
    expect(mockPlay).toHaveBeenCalledWith({ id: 'slow:jente', url: 'https://s3/alone-jente', speed: 0.75 });
    const off = await render(false);
    expect(byLabel(off, 'soundSession.step.slowA11y:jente')).toHaveLength(0);
  });
});
