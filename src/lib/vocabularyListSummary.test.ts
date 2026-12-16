jest.mock('../repositories/VocabularyImportRepository', () => ({ vocabularyImportRepository: {} }));
jest.mock('./swrCache', () => ({}));

import { ApiError } from '../api/client';
import type { VocabularyListSummary } from '../api/vocabulary';
import { loadListSummary, type ListSummaryDeps } from './vocabularyListSummary';

const SUMMARY: VocabularyListSummary = {
  id: 'list-1',
  slug: null,
  title: 'Ord',
  description: null,
  targetLanguage: 'nb',
  difficultyLevel: 'B1',
  createdAt: '2026-10-01T00:00:00.000Z',
};

const offline = () => new ApiError({ message: 'offline', status: null, code: 'NETWORK_ERROR' });

function deps(overrides: Partial<ListSummaryDeps> = {}): ListSummaryDeps & { stored: Map<string, unknown> } {
  const stored = new Map<string, unknown>();
  return {
    stored,
    load: jest.fn().mockResolvedValue(SUMMARY),
    readCached: jest.fn().mockResolvedValue(null),
    store: jest.fn(async (key, value) => {
      stored.set(key, value);
    }),
    deckOf: jest.fn().mockResolvedValue(null),
    ...overrides,
  };
}

describe('loadListSummary (1.8-158)', () => {
  it('asks the server and keeps the answer for offline', async () => {
    const d = deps();

    expect(await loadListSummary('list-1', d)).toEqual(SUMMARY);
    expect(d.stored.get('vocab-list:list-1')).toEqual(SUMMARY);
  });

  it('answers from the kept copy when the server is out of reach', async () => {
    const d = deps({
      load: jest.fn().mockRejectedValue(offline()),
      readCached: jest.fn().mockResolvedValue(SUMMARY),
    });

    expect(await loadListSummary('list-1', d)).toEqual(SUMMARY);
    expect(d.readCached).toHaveBeenCalledWith('vocab-list:list-1');
  });

  it('falls back on the list’s deck — a list downloaded before the copy was kept', async () => {
    const d = deps({
      load: jest.fn().mockRejectedValue(offline()),
      deckOf: jest.fn().mockResolvedValue({ title: 'Ord', languageCode: 'nb', level: null }),
    });

    expect(await loadListSummary('list-1', d)).toMatchObject({
      id: 'list-1',
      targetLanguage: 'nb',
      difficultyLevel: '',
    });
  });

  it('fails offline with neither a copy nor a deck', async () => {
    const d = deps({ load: jest.fn().mockRejectedValue(offline()) });

    await expect(loadListSummary('list-1', d)).rejects.toBeInstanceOf(ApiError);
  });

  it('lets a refusal stand, copy or not', async () => {
    const d = deps({
      load: jest.fn().mockRejectedValue(new ApiError({ message: 'gone', status: 404 })),
      readCached: jest.fn().mockResolvedValue(SUMMARY),
    });

    await expect(loadListSummary('list-1', d)).rejects.toMatchObject({ status: 404 });
    expect(d.readCached).not.toHaveBeenCalled();
  });
});
