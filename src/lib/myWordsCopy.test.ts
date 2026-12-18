const mockSnapshots = new Map<string, unknown>();
jest.mock('./swrCache', () => ({
  readCacheSnapshot: async (key: string) => mockSnapshots.get(key) ?? null,
  writeCacheSnapshot: async (key: string, value: unknown) => {
    mockSnapshots.set(key, value);
  },
}));

jest.mock('../api/personalVocabulary', () => ({ listMyWords: jest.fn() }));

import { ApiError } from '../api/client';
import { listMyWords, type PersonalWord } from '../api/personalVocabulary';
import { authStore } from '../store/authStore';
import { listMyWordsOrCopy, readMyWordsCopy } from './myWordsCopy';

const mockList = listMyWords as jest.Mock;
const offline = () => new ApiError({ message: 'offline', status: null, code: 'NETWORK_ERROR' });
const word = (w: string, targetLanguage = 'nb') =>
  ({ entryId: w, vocabularyItemId: `item-${w}`, word: w, targetLanguage }) as PersonalWord;

beforeEach(() => {
  mockSnapshots.clear();
  mockList.mockReset();
  authStore.setSignedIn({ id: 'user-1', email: 'a@b.c', roles: ['student'] });
});

describe('listMyWordsOrCopy (1.8-158)', () => {
  it('keeps the whole list it reads, per learner and language', async () => {
    mockList.mockResolvedValue([word('viktig')]);

    expect(await listMyWordsOrCopy({ translationLanguage: 'ru' })).toEqual({
      words: [word('viktig')],
      fromCopy: false,
    });
    expect(await readMyWordsCopy('ru')).toEqual([word('viktig')]);
    expect(await readMyWordsCopy('uk')).toBeNull();
  });

  it('does not keep a list filtered by language — it would shrink the copy', async () => {
    mockList.mockResolvedValue([word('viktig')]);

    await listMyWordsOrCopy({ translationLanguage: 'ru', targetLanguage: 'nb' });

    expect(await readMyWordsCopy('ru')).toBeNull();
  });

  it('answers from the copy offline, filtered by language when asked', async () => {
    mockList.mockResolvedValueOnce([word('viktig'), word('important', 'en')]);
    await listMyWordsOrCopy({ translationLanguage: 'ru' });
    mockList.mockRejectedValue(offline());

    expect(
      await listMyWordsOrCopy({ translationLanguage: 'ru', targetLanguage: 'nb' }),
    ).toEqual({ words: [word('viktig')], fromCopy: true });
  });

  it('never shows one learner the copy of another', async () => {
    mockList.mockResolvedValueOnce([word('viktig')]);
    await listMyWordsOrCopy({ translationLanguage: 'ru' });
    authStore.setSignedIn({ id: 'user-2', email: 'x@y.z', roles: ['student'] });
    mockList.mockRejectedValue(offline());

    await expect(listMyWordsOrCopy({ translationLanguage: 'ru' })).rejects.toBeInstanceOf(ApiError);
  });

  it('lets a refusal stand', async () => {
    mockList.mockResolvedValueOnce([word('viktig')]);
    await listMyWordsOrCopy({ translationLanguage: 'ru' });
    mockList.mockRejectedValue(new ApiError({ message: 'no', status: 403 }));

    await expect(listMyWordsOrCopy({ translationLanguage: 'ru' })).rejects.toMatchObject({
      status: 403,
    });
  });
});
