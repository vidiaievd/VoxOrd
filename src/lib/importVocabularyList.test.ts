const mockSync = jest.fn(async (_lang: string) => ({ words: [], introduced: 0 }));
jest.mock('./myWordsSync', () => ({ syncMyWords: (lang: string) => mockSync(lang) }));
const mockReader = jest.fn();
jest.mock('./courseResources', () => ({
  vocabularyListResource: (listId: string, lang: string) => ({ load: () => mockReader(listId, lang) }),
}));
jest.mock('./vocabularyListSummary', () => ({
  loadListSummary: async (listId: string) => ({ id: listId, targetLanguage: 'nb', title: 'L' }),
}));
const mockPlan = jest.fn((..._args: unknown[]) => ({ plan: true }));
jest.mock('../repositories/vocabularyImportMapping', () => ({
  buildImportPlan: (...args: unknown[]) => mockPlan(...args),
}));
const mockImport = jest.fn(async (..._args: unknown[]) => undefined);
jest.mock('../repositories/VocabularyImportRepository', () => ({
  vocabularyImportRepository: { importList: (...args: unknown[]) => mockImport(...args) },
}));
jest.mock('../i18n', () => ({ translate: (key: string) => key }));

import { importVocabularyListById } from './importVocabularyList';

/** The import the review session runs for a list its due words sit in (1.8-162, В). */
describe('importVocabularyListById', () => {
  beforeEach(() => jest.clearAllMocks());

  it('imports a course list in the translation language', async () => {
    mockReader.mockResolvedValue({ title: 'L', items: [] });
    await importVocabularyListById('list-1', 'uk');
    expect(mockReader).toHaveBeenCalledWith('list-1', 'uk');
    expect(mockPlan.mock.calls[0][2]).toBe('uk');
    expect(mockImport).toHaveBeenCalledWith({ plan: true }, { coursesGroupTitle: 'vocabulary.coursesGroup' });
  });

  it('brings «My words» in by its own sync', async () => {
    await importVocabularyListById('personal:nb', 'uk');
    expect(mockSync).toHaveBeenCalledWith('uk');
    expect(mockReader).not.toHaveBeenCalled();
  });

  it('lets a failed read throw — the session leaves the list unresolved', async () => {
    mockReader.mockRejectedValue(new Error('403'));
    await expect(importVocabularyListById('list-x', 'uk')).rejects.toThrow('403');
    expect(mockImport).not.toHaveBeenCalled();
  });
});
