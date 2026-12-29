import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { useCard, type UseCardResult } from './useCard';
import { getNextWord } from '../db/words';
import { cardStateRepository } from '../repositories/CardStateRepository';
import { sessionRepository } from '../repositories/SessionRepository';

jest.mock('../db/words', () => ({
  getNextWord: jest.fn(),
  getUpcomingSounds: jest.fn(async () => []),
  getWordForms: jest.fn(async () => [{ formType: 'plural', form: 'stillinger' }]),
  countWaitingWords: jest.fn(async () => 3),
}));
jest.mock('../services/wordPlayer', () => ({ prefetchWordSounds: jest.fn(async () => undefined) }));
jest.mock('./useWordSound', () => ({ PREFETCH_AHEAD: 5 }));
jest.mock('../lib/translationLanguage', () => ({ currentTranslationLanguage: () => 'ru' }));
jest.mock('../repositories/CardStateRepository', () => ({
  cardStateRepository: { isFamiliar: jest.fn() },
}));
jest.mock('../repositories/WordExampleRepository', () => ({
  wordExampleRepository: {
    getForWord: jest.fn(async () => [{ sentence: 'Jeg har en stilling.', translation: null }]),
  },
}));
jest.mock('../repositories/SessionRepository', () => ({
  sessionRepository: {
    create: jest.fn(async () => 7),
    recordResult: jest.fn(async () => undefined),
    finish: jest.fn(async () => 0),
  },
}));
jest.mock('../repositories/UserRepository', () => ({
  userRepository: { addXP: jest.fn(), recordActivity: jest.fn() },
}));
jest.mock('../repositories/ActivityRepository', () => ({
  activityRepository: { recordWords: jest.fn() },
}));

let mockExperiments: Record<string, boolean> = {};
let mockLimit = 20;
jest.mock('../store/settingsStore', () => ({
  settingsStore: {
    get: (key: string) => (key === 'cardsPerSession' ? mockLimit : mockExperiments),
  },
}));

const word = (id: number) => ({ id, word: `ord ${id}`, translation: 'слово', languageCode: 'no' });

let api!: UseCardResult;
const tracking = { onAnswer: jest.fn() };
function Probe() {
  api = useCard(1, 'assessment', undefined, undefined, tracking);
  return null;
}

/** Words 1, 2, 3 in turn; `familiar` are the ones learned before. */
async function sit(familiar: number[]) {
  (getNextWord as jest.Mock).mockImplementation(async (_deck: number, seen: number[] = []) =>
    seen.length < 3 ? word(seen.length + 1) : null,
  );
  (cardStateRepository.isFamiliar as jest.Mock).mockImplementation(async (id: number) =>
    familiar.includes(id),
  );
  await act(async () => {
    renderer.create(<Probe />);
  });
}

const swipe = () => act(async () => api.onSwipe('right'));

describe('useCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockExperiments = {};
    mockLimit = 20;
  });

  it('shows a new word forward and a familiar one reversed, with its example', async () => {
    await sit([2]);
    expect(api.direction).toBe('forward');
    expect(api.example?.sentence).toBe('Jeg har en stilling.');
    await swipe();
    expect(api.direction).toBe('reverse');
  });

  it('knows how many cards the sitting has and the forms of its word', async () => {
    await sit([]);
    expect(api.total).toBe(3);
    expect(api.word?.forms).toEqual([{ formType: 'plural', form: 'stillinger' }]);
  });

  it('counts no further than «Cards per session»', async () => {
    mockLimit = 2;
    await sit([]);
    expect(api.total).toBe(2);
  });

  it('shows everything forward with reverse cards switched off', async () => {
    mockExperiments = { reverseCards: false };
    await sit([1, 2, 3]);
    expect(api.direction).toBe('forward');
    await swipe();
    expect(api.direction).toBe('forward');
  });

  it('records a reverse card as it records a forward one', async () => {
    await sit([1]);
    expect(api.direction).toBe('reverse');
    await swipe();
    expect(tracking.onAnswer).toHaveBeenCalledWith(1, { correct: true });
    expect(sessionRepository.recordResult).toHaveBeenCalledWith(
      expect.objectContaining({ wordId: 1, exerciseType: 'flashcard', isCorrect: true }),
    );
  });

  it('stops at «Cards per session» and says that more is waiting', async () => {
    mockLimit = 2;
    await sit([]);
    await swipe();
    expect(api.isEmpty).toBe(false);
    await swipe();
    expect(api.isEmpty).toBe(true);
    expect(api.limitReached).toBe(true);
    expect(sessionRepository.finish).toHaveBeenCalledTimes(1);
  });
});
