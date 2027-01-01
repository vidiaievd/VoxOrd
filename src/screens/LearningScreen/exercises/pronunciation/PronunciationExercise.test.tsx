import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { createMockRecorder, type MockRecorder } from '../../../../services/recorder';
import { PronunciationExercise } from './PronunciationExercise';

jest.mock('../../../../components/practice', () => ({
  SessionHeader: () => null,
  StatStrip: ({ items }: { items: { value: string }[] }) => {
    const { Text: T } = require('react-native');
    return <T>{items.map(i => i.value).join()}</T>;
  },
}));
jest.mock('../../../ExerciseRunner/PronunciationTrainer', () => ({ TrainerScreen: () => null }));
jest.mock('../../SessionResultsScreen', () => ({ resultTitleKey: () => 'results.good' }));
jest.mock('../../ModeShell', () => ({ ModeShell: () => null }));
jest.mock('../../../../hooks/useWordSound', () => ({
  useCardSound: () => ({ canSay: true, say: jest.fn(), cancel: jest.fn() }),
}));
const mockPlay = jest.fn(async () => 'played');
jest.mock('../../../../hooks/useClipPlayer', () => ({
  useClipPlayer: () => ({ anyPlaying: false, play: mockPlay, stop: jest.fn() }),
}));
let mockOffline = false;
jest.mock('../../../../hooks/useConnectivity', () => ({
  useConnectivity: () => (mockOffline ? 'offline' : 'online'),
}));
let mockOffered = true;
jest.mock('../../../../hooks/useWordCheckAccess', () => ({
  platformLanguage: (code: string) => code,
  useWordCheckAccess: () => ({ offeredFor: () => mockOffered, markSpent: jest.fn(), markUnavailable: jest.fn() }),
}));
let mockMic: MockRecorder;
jest.mock('../../../../services/recorder', () => ({
  ...jest.requireActual('../../../../services/recorder'),
  createNativeRecorder: () => mockMic,
}));
const mockUpload = jest.fn();
jest.mock('../../../../api/media', () => ({
  uploadRecording: (...a: unknown[]) => mockUpload(...a),
  fetchMediaAsset: async () => ({ id: 'asset-1', status: 'READY' }),
  deleteMediaAsset: async () => undefined,
}));
const mockCheck = jest.fn();
jest.mock('../../../../api/wordChecks', () => ({ checkWord: (...a: unknown[]) => mockCheck(...a) }));
const word = (id: number, over = {}) => ({
  id,
  word: 'stilling',
  translation: 'должность',
  languageCode: 'no',
  partOfSpeech: 'noun',
  gender: 'masculine',
  platformItemId: `item-${id}`,
  audioMediaId: null,
  ...over,
});
const mockWords = jest.fn();
jest.mock('../../../../repositories/PronunciationRepository', () => ({
  getPronunciationWords: () => mockWords(),
}));

const onBack = jest.fn();

async function mount() {
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<PronunciationExercise deckId={1} onBack={onBack} />);
  });
  const texts = () => tree.root.findAllByType(Text).map(t => [t.props.children].flat().join(''));
  const button = (label: string) =>
    tree.root.findAll(n => n.props.label === label && typeof n.props.onPress === 'function')[0];
  const press = async (label: string) => {
    await act(async () => {
      button(label)!.props.onPress();
      await jest.advanceTimersByTimeAsync(0);
    });
  };
  const take = async (start: string) => {
    await press(start);
    await press('Стоп');
  };
  return { tree, texts, button, press, take };
}

describe('PronunciationExercise', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockOffline = false;
    mockOffered = true;
    mockMic = createMockRecorder();
    mockUpload.mockResolvedValue({ assetId: 'asset-1' });
    mockWords.mockResolvedValue([word(1)]);
  });
  afterEach(() => jest.useRealTimers());

  it('scores a word and ends on how many were clear', async () => {
    mockCheck.mockResolvedValue({
      status: 'ok',
      text: 'stilling',
      words: [{ text: 'stilling', accuracy: 82, phonemes: [] }],
    });
    const s = await mount();
    expect(s.texts()).toContain('en stilling');
    await s.take('Сказать и проверить');
    expect(s.texts()).toContain('82 из 100');
    await s.press('Послушать себя');
    expect(mockPlay).toHaveBeenCalled();
    await s.press('Готово');
    expect(s.texts()).toContain('1/1');
  });

  it.each([
    ['offline', () => { mockOffline = true; mockOffered = false; }, 'Нет сети'],
    ['without credits', () => { mockOffered = false; }, 'Здесь без оценки'],
  ])('%s records to be listened to and sends nothing', async (_name, arrange, note) => {
    arrange();
    const s = await mount();
    expect(s.texts().some(t => t.startsWith(note))).toBe(true);
    await s.take('Записать себя');
    expect(s.button('Послушать себя')).toBeDefined();
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockCheck).not.toHaveBeenCalled();
    await s.press('Готово');
    // Nothing was scored: there is no result to show.
    expect(onBack).toHaveBeenCalled();
  });

  it('does not send a word only this phone has', async () => {
    mockWords.mockResolvedValue([word(1, { platformItemId: null })]);
    const s = await mount();
    await s.take('Записать себя');
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('records by ear once a word has had its checks for the day', async () => {
    mockCheck.mockResolvedValue({ status: 'refused', reason: 'attempt_limit', periodEnd: null });
    const s = await mount();
    await s.take('Сказать и проверить');
    await s.take('Записать себя');
    expect(mockCheck).toHaveBeenCalledTimes(1);
  });

  it('starts the next word clean', async () => {
    mockWords.mockResolvedValue([word(1), word(2, { word: 'jobb', gender: null })]);
    mockOffered = false;
    const s = await mount();
    await s.take('Записать себя');
    await s.press('Следующее слово');
    expect(s.texts()).toContain('jobb');
    expect(s.button('Послушать себя')).toBeUndefined();
  });
});
