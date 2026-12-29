import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { FlipCard } from './FlipCard';
import type { Word } from '../../db/words';

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    interpolate: () => 0,
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: number) => ({ value }),
    withTiming: (value: number) => value,
  };
});
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-gesture-handler', () => {
  const pan: Record<string, () => unknown> = {};
  pan.onUpdate = () => pan;
  pan.onEnd = () => pan;
  return {
    Gesture: { Pan: () => pan },
    GestureDetector: ({ children }: { children: unknown }) => children,
  };
});
jest.mock('../../hooks/useWordSound', () => ({
  useCardSound: () => ({ canSay: true, say: jest.fn(), cancel: jest.fn() }),
}));

const word = {
  id: 1,
  word: 'stilling',
  translation: 'должность',
  languageCode: 'no',
  partOfSpeech: 'noun',
  gender: 'masculine',
} as unknown as Word;

const texts = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));
const speakers = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAll(n => n.props.icon === 'SpeakerHigh').length;

function mount(direction: 'forward' | 'reverse') {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <FlipCard
        word={word}
        direction={direction}
        example={{ sentence: 'Jeg søker en stilling.', translation: 'Я ищу должность.' }}
        onSwipe={jest.fn()}
        onFlip={jest.fn()}
      />,
    );
  });
  const flip = () =>
    act(() => tree.root.findAll(n => n.props.accessibilityRole === 'button' && !n.props.icon)[0]!.props.onPress());
  return { tree, flip };
}

describe('FlipCard', () => {
  it('gives nothing of the word away before a reverse card turns', () => {
    const { tree, flip } = mount('reverse');
    expect(texts(tree)).toContain('должность');
    expect(JSON.stringify(tree.toJSON())).not.toContain('stilling');
    expect(speakers(tree)).toBe(0);
    flip();
    expect(texts(tree)).toContain('en stilling');
    expect(texts(tree)).toContain('Jeg søker en stilling.');
    expect(speakers(tree)).toBeGreaterThan(0);
  });

  it('keeps the speaker on a forward card and the example on its back', () => {
    const { tree, flip } = mount('forward');
    expect(texts(tree)).toContain('en stilling');
    expect(speakers(tree)).toBeGreaterThan(0);
    expect(texts(tree)).not.toContain('Jeg søker en stilling.');
    flip();
    expect(texts(tree)).toContain('должность');
    expect(texts(tree)).toContain('Jeg søker en stilling.');
  });
});
