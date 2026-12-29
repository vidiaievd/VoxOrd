jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => undefined }),
}));
jest.mock('../lib/importVocabularyList', () => ({ importVocabularyListById: jest.fn() }));
jest.mock('../repositories/VocabularyImportRepository', () => ({ vocabularyImportRepository: {} }));
jest.mock('../store/authStore', () => ({ authStore: {} }));
jest.mock('../lib/translationLanguage', () => ({ currentTranslationLanguage: () => 'ru' }));

import { backfillWordRecordings, type BackfillDeps } from './wordSoundBackfill';

function make(over: Partial<BackfillDeps> = {}) {
  const deps: BackfillDeps = {
    userId: () => 'u1',
    isDone: async () => false,
    markDone: jest.fn(async () => undefined),
    listIds: async () => ['l1', 'personal:nb', 'l2'],
    importList: jest.fn(async () => undefined),
    ...over,
  };
  return deps;
}

describe('backfillWordRecordings', () => {
  it('imports the course lists again, once', async () => {
    const deps = make();
    await backfillWordRecordings(deps);
    expect(deps.importList).toHaveBeenCalledTimes(2);
    expect(deps.importList).not.toHaveBeenCalledWith('personal:nb');
    expect(deps.markDone).toHaveBeenCalledWith('u1');

    const again = make({ isDone: async () => true });
    await backfillWordRecordings(again);
    expect(again.importList).not.toHaveBeenCalled();
  });

  it('passes over a list the learner may no longer read', async () => {
    const deps = make({
      importList: jest.fn(async (id: string) => {
        if (id === 'l1') throw Object.assign(new Error('403'), { status: 403 });
      }),
    });
    await backfillWordRecordings(deps);
    expect(deps.importList).toHaveBeenCalledTimes(2);
    expect(deps.markDone).toHaveBeenCalled();
  });
});
