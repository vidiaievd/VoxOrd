import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { createMockRecorder, type MockRecorder } from '../../services/recorder';
import { FlipCard, type FlipCardHandle } from './FlipCard';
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
const mockCancelSound = jest.fn();
jest.mock('../../hooks/useWordSound', () => ({
  useCardSound: () => ({ canSay: true, say: jest.fn(), cancel: mockCancelSound }),
}));
let mockMic: MockRecorder;
jest.mock('../../services/recorder', () => ({
  ...jest.requireActual('../../services/recorder'),
  createNativeRecorder: () => mockMic,
}));
const mockUpload = jest.fn();
jest.mock('../../api/media', () => ({
  uploadRecording: (...a: unknown[]) => mockUpload(...a),
  fetchMediaAsset: async () => ({ id: 'asset-1', status: 'READY' }),
  deleteMediaAsset: async () => undefined,
}));
const mockCheck = jest.fn();
jest.mock('../../api/wordChecks', () => ({ checkWord: (...a: unknown[]) => mockCheck(...a) }));

const word = {
  id: 1,
  word: 'stilling',
  translation: 'должность',
  languageCode: 'no',
  partOfSpeech: 'noun',
  gender: 'masculine',
  platformItemId: 'item-1',
} as unknown as Word;

const texts = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));
const speakers = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAll(n => n.props.icon === 'SpeakerHigh').length;

const checks = { offeredFor: jest.fn(() => true), markSpent: jest.fn(), markUnavailable: jest.fn() };
const card = React.createRef<FlipCardHandle>();
const onSwipe = jest.fn();
const onRecording = jest.fn();
const onTrain = jest.fn();

function mount(direction: 'forward' | 'reverse', over: Partial<Word> = {}, train?: () => void) {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <FlipCard
        ref={card}
        word={{ ...word, ...over }}
        direction={direction}
        example={{ sentence: 'Jeg søker en stilling.', translation: 'Я ищу должность.' }}
        onSwipe={onSwipe}
        onFlip={jest.fn()}
        checks={checks}
        onRecording={onRecording}
        onTrain={train}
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

describe('the microphone on the back (plan 106, К4)', () => {
  const buttons = (tree: renderer.ReactTestRenderer, icon: string) => tree.root.findAll(n => n.props.icon === icon);
  const press = (tree: renderer.ReactTestRenderer, icon: string) =>
    act(async () => buttons(tree, icon)[0]!.props.onPress());
  const heard = (text: string, words: [string, number][]) => ({
    status: 'ok',
    text,
    words: words.map(([w, accuracy]) => ({ text: w, passageIndex: 0, accuracy, phonemes: [{ symbol: 'ʃ', accuracy, startMs: 0, durationMs: 9 }] })),
  });
  async function say(tree: renderer.ReactTestRenderer) {
    await press(tree, 'Microphone');
    await press(tree, 'Stop');
  }

  beforeEach(() => {
    jest.clearAllMocks();
    checks.offeredFor.mockReturnValue(true);
    mockMic = createMockRecorder();
    mockUpload.mockResolvedValue({ assetId: 'asset-1' });
  });

  it('is on the back only, and only where a check is offered', () => {
    const { tree, flip } = mount('forward');
    expect(buttons(tree, 'Microphone')).toHaveLength(0);
    flip();
    expect(buttons(tree, 'Microphone').length).toBeGreaterThan(0);
    act(() => tree.unmount());

    checks.offeredFor.mockReturnValue(false);
    const off = mount('forward');
    off.flip();
    expect(buttons(off.tree, 'Microphone')).toHaveLength(0);
  });

  it('is not offered for a word the server does not know', () => {
    const { tree, flip } = mount('forward', { platformItemId: null });
    flip();
    expect(buttons(tree, 'Microphone')).toHaveLength(0);
  });

  it('holds the card while it records, with the word silent', async () => {
    const { tree, flip } = mount('forward');
    flip();
    await press(tree, 'Microphone');
    expect(mockCancelSound).toHaveBeenCalled();
    expect(onRecording).toHaveBeenLastCalledWith(true);
    const { scheduleOnRN } = jest.requireMock('react-native-worklets');
    act(() => card.current!.swipe('right'));
    flip();
    expect(scheduleOnRN).not.toHaveBeenCalled();
    expect(texts(tree)).toContain('должность');
    mockCheck.mockResolvedValue(heard('stilling', [['stilling', 90]]));
    await press(tree, 'Stop');
    expect(onRecording).toHaveBeenLastCalledWith(false);
    act(() => card.current!.swipe('right'));
    expect(scheduleOnRN).toHaveBeenCalled();
  });

  it('shows how close the word was and its unclear sound', async () => {
    mockCheck.mockResolvedValue(heard('stilling', [['stilling', 54]]));
    const { tree, flip } = mount('reverse');
    flip();
    await say(tree);
    expect(mockCheck).toHaveBeenCalledWith('item-1', 'asset-1');
    const shown = texts(tree).join('\n');
    expect(shown).toMatch(/54/);
    expect(shown).not.toContain('%');
    expect(shown).toContain('[ʃ]');
  });

  it('offers training for a weak word only, and only where there is a trainer', async () => {
    const trains = (tree: renderer.ReactTestRenderer) => tree.root.findAll(n => n.props.variant === 'secondary' && n.props.size === 36);
    mockCheck.mockResolvedValue(heard('stilling', [['stilling', 54]]));
    const without = mount('forward');
    without.flip();
    await say(without.tree);
    expect(trains(without.tree)).toHaveLength(0);
    const { tree, flip } = mount('forward', {}, onTrain);
    flip();
    await say(tree);
    act(() => trains(tree)[0]!.props.onPress());
    expect(onTrain).toHaveBeenCalledWith([{ text: 'stilling', score: 54, weak: true }]);
    mockCheck.mockResolvedValue(heard('stilling', [['stilling', 80]]));
    await say(tree);
    expect(trains(tree)).toHaveLength(0);
  });

  it('underlines the weak words of an expression', async () => {
    mockCheck.mockResolvedValue(heard('passe på', [['passe', 90], ['på', 30]]));
    const { tree, flip } = mount('forward', { word: 'passe på ...', partOfSpeech: 'verb' });
    flip();
    await say(tree);
    expect(texts(tree).join('\n')).toMatch(/60/);
    const weak = tree.root.findAll(n => n.type === Text && n.props.testID === 'weak-word');
    expect(weak.map(n => n.props.children)).toEqual(['på']);
  });

  it.each([
    [{ status: 'failed', errorCode: 'recording_inaudible' }],
    [{ status: 'refused', reason: 'no_speech', periodEnd: null }],
    [{ status: 'ok', text: 'stilling', words: [] }],
  ])('gives no score when nothing was heard: %j', async answer => {
    mockCheck.mockResolvedValue(answer);
    const { tree, flip } = mount('forward');
    flip();
    await say(tree);
    expect(texts(tree).join('\n')).not.toMatch(/\d/);
    expect(buttons(tree, 'Microphone').length).toBeGreaterThan(0);
  });

  it('closes the microphone until the credits renew', async () => {
    mockCheck.mockResolvedValue({ status: 'refused', reason: 'pool_empty', periodEnd: '2027-01-01T00:00:00.000Z' });
    const { tree, flip } = mount('forward');
    flip();
    await say(tree);
    expect(checks.markSpent).toHaveBeenCalledWith('2027-01-01T00:00:00.000Z');
  });

  it('closes it for this word alone when the word was tried enough today', async () => {
    mockCheck.mockResolvedValue({ status: 'refused', reason: 'attempt_limit', periodEnd: null });
    const { tree, flip } = mount('forward');
    flip();
    await say(tree);
    expect(buttons(tree, 'Microphone')).toHaveLength(0);
    expect(checks.markSpent).not.toHaveBeenCalled();
  });

  it('sends the same take again when it was not converted yet', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    mockCheck
      .mockResolvedValueOnce({ status: 'failed', errorCode: 'recording_not_ready' })
      .mockResolvedValueOnce(heard('stilling', [['stilling', 77]]));
    const { tree, flip } = mount('forward');
    flip();
    await say(tree);
    await act(async () => void jest.advanceTimersByTime(700));
    await act(async () => void (await new Promise<void>(r => setImmediate(r))));
    jest.useRealTimers();
    expect(mockUpload).toHaveBeenCalledTimes(1);
    expect(mockCheck).toHaveBeenCalledTimes(2);
    expect(texts(tree).join('\n')).toMatch(/77/);
  });
});
