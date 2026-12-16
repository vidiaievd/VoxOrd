import { ApiError } from '../api/client';
import type {
  CaptureWordRequest,
  CaptureWordResponse,
} from '../api/personalVocabulary';

/** In-memory stand-in for the device's async storage. */
const mockStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async (key: string) => mockStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mockStorage.set(key, value);
    },
  }),
}));

jest.mock('../api/personalVocabulary', () => ({
  captureWord: jest.fn(),
}));

const mockSyncMyWords = jest.fn();
jest.mock('../lib/myWordsSync', () => ({
  syncMyWords: (language: string) => mockSyncMyWords(language),
}));

const mockHasWord = jest.fn();
jest.mock('../repositories/VocabularyImportRepository', () => ({
  vocabularyImportRepository: { hasWordForItem: (id: string) => mockHasWord(id) },
}));

const mockIntroduceLocally = jest.fn();
jest.mock('../services/vocabularyReplica', () => ({
  vocabularyReplica: { introduceLocally: (id: string) => mockIntroduceLocally(id) },
}));

import { captureWord } from '../api/personalVocabulary';
import { wordCaptureQueueStore } from './wordCaptureQueueStore';
import { authStore } from './authStore';

const LEARNER = { id: 'user-1', email: 'a@b.c', roles: ['student'] };
const OTHER = { id: 'user-2', email: 'x@y.z', roles: ['student'] };

const mockCapture = captureWord as jest.Mock;

const request = (surfaceForm: string): CaptureWordRequest => ({
  targetLanguage: 'nb',
  translationLanguage: 'ru',
  surfaceForm,
});

const response = (word: string): CaptureWordResponse =>
  ({
    word: { word, status: 'pending' },
    created: true,
  } as unknown as CaptureWordResponse);

const offline = () =>
  new ApiError({ message: 'offline', status: null, code: 'NETWORK_ERROR' });

describe('wordCaptureQueueStore', () => {
  beforeEach(async () => {
    mockCapture.mockReset();
    // Drain whatever a previous test left queued, whoever's it is.
    mockCapture.mockResolvedValue(response('x'));
    for (const user of [OTHER, LEARNER]) {
      authStore.setSignedIn(user);
      await wordCaptureQueueStore.flush();
    }
    mockCapture.mockReset();
    mockSyncMyWords.mockReset().mockResolvedValue({ words: [], introduced: 0 });
    mockHasWord.mockReset().mockResolvedValue(true);
    mockIntroduceLocally.mockReset().mockResolvedValue(true);
  });

  it('keeps a word captured offline for its own learner', async () => {
    mockCapture.mockRejectedValue(offline());
    await wordCaptureQueueStore.submit(request('selv'));

    authStore.setSignedIn(OTHER);
    mockCapture.mockReset();
    mockCapture.mockResolvedValue(response('selv'));
    await wordCaptureQueueStore.flush();
    expect(mockCapture).not.toHaveBeenCalled();
    expect(wordCaptureQueueStore.pendingCount).toBe(0);

    authStore.setSignedIn(LEARNER);
    expect(wordCaptureQueueStore.pendingCount).toBe(1);
    await wordCaptureQueueStore.flush();
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(wordCaptureQueueStore.pendingCount).toBe(0);
  });

  it('sends a word at once when there is a connection', async () => {
    mockCapture.mockResolvedValue(response('selv'));

    const outcome = await wordCaptureQueueStore.submit(request('selv'));

    expect(outcome.kind).toBe('saved');
    expect(wordCaptureQueueStore.pendingCount).toBe(0);
  });

  it('keeps a word tapped offline and sends it with the next flush', async () => {
    mockCapture.mockRejectedValueOnce(offline());

    const outcome = await wordCaptureQueueStore.submit(request('viktig'));

    expect(outcome.kind).toBe('queued');
    expect(wordCaptureQueueStore.pendingCount).toBe(1);
    expect(JSON.parse(mockStorage.get('queue') ?? '[]')).toHaveLength(1);

    mockCapture.mockResolvedValue(response('viktig'));
    await wordCaptureQueueStore.flush();

    expect(mockCapture).toHaveBeenLastCalledWith(request('viktig'));
    expect(wordCaptureQueueStore.pendingCount).toBe(0);
  });

  it('hands a refusal back instead of queueing it', async () => {
    mockCapture.mockRejectedValueOnce(
      new ApiError({ message: 'phrase', status: 422 }),
    );

    const outcome = await wordCaptureQueueStore.submit(request('ta seg av'));

    expect(outcome.kind).toBe('refused');
    expect(wordCaptureQueueStore.pendingCount).toBe(0);
  });

  it('a flush still offline keeps the word', async () => {
    mockCapture.mockRejectedValue(offline());
    await wordCaptureQueueStore.submit(request('ofte'));

    await wordCaptureQueueStore.flush();

    expect(wordCaptureQueueStore.pendingCount).toBe(1);
  });

  describe('a word added offline (1.8-158)', () => {
    it('goes into review on the phone when it is a course word the phone holds', async () => {
      mockCapture.mockRejectedValue(offline());

      await wordCaptureQueueStore.submit({ ...request('viktig'), vocabularyItemId: 'item-1' });

      expect(mockIntroduceLocally).toHaveBeenCalledWith('item-1');
    });

    it('does not when no deck on the phone holds the word, nor for a word of one’s own', async () => {
      mockCapture.mockRejectedValue(offline());
      mockHasWord.mockResolvedValue(false);

      await wordCaptureQueueStore.submit({ ...request('viktig'), vocabularyItemId: 'item-1' });
      await wordCaptureQueueStore.submit(request('selv'));

      expect(mockIntroduceLocally).not.toHaveBeenCalled();
      expect(wordCaptureQueueStore.pendingCount).toBe(2);
    });

    it('still saves the word when the phone could not put it into review', async () => {
      mockCapture.mockRejectedValue(offline());
      mockIntroduceLocally.mockRejectedValue(new Error('db'));

      const outcome = await wordCaptureQueueStore.submit({
        ...request('viktig'),
        vocabularyItemId: 'item-1',
      });

      expect(outcome.kind).toBe('queued');
    });

    it('is put into review on the server once delivered, in its translation language', async () => {
      mockCapture.mockRejectedValue(offline());
      await wordCaptureQueueStore.submit(request('viktig'));
      await wordCaptureQueueStore.submit({ ...request('ofte'), translationLanguage: 'uk' });

      mockCapture.mockReset().mockResolvedValue(response('x'));
      await wordCaptureQueueStore.flush();

      expect(mockSyncMyWords.mock.calls.map(c => c[0]).sort()).toEqual(['ru', 'uk']);
    });

    it('asks nothing of the server when nothing was delivered', async () => {
      mockCapture.mockRejectedValue(offline());
      await wordCaptureQueueStore.submit(request('viktig'));

      await wordCaptureQueueStore.flush();

      expect(mockSyncMyWords).not.toHaveBeenCalled();
    });

    it('lists the learner’s queued words for the screens, with the course item when known', async () => {
      mockCapture.mockRejectedValue(offline());
      await wordCaptureQueueStore.submit({
        ...request('viktig'),
        translation: 'важный',
        vocabularyItemId: 'item-1',
      });
      authStore.setSignedIn(OTHER);
      await wordCaptureQueueStore.submit(request('selv'));
      authStore.setSignedIn(LEARNER);

      const words = await wordCaptureQueueStore.queuedWords();

      expect(words).toEqual([
        expect.objectContaining({
          surfaceForm: 'viktig',
          translation: 'важный',
          vocabularyItemId: 'item-1',
          targetLanguage: 'nb',
        }),
      ]);
    });

    it('sends the course item with the word, so the server takes that item', async () => {
      mockCapture.mockRejectedValueOnce(offline());
      const phrase = { ...request('pull request'), vocabularyItemId: 'item-1' };
      await wordCaptureQueueStore.submit(phrase);

      mockCapture.mockResolvedValue(response('pull request'));
      await wordCaptureQueueStore.flush();

      expect(mockCapture).toHaveBeenLastCalledWith(phrase);
    });
  });
});
