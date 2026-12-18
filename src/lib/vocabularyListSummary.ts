import { isServerOutOfReach } from '../api/isNetworkError';
import type { VocabularyListSummary } from '../api/vocabulary';
import { vocabularyImportRepository } from '../repositories/VocabularyImportRepository';
import { vocabularyListSummaryResource } from './courseResources';
import { readCachedAny, setMemoryCache, writeCacheSnapshot } from './swrCache';

export interface ListSummaryDeps {
  load(listId: string): Promise<VocabularyListSummary>;
  readCached(key: string): Promise<VocabularyListSummary | null>;
  store(key: string, value: VocabularyListSummary): Promise<void>;
  /** The list's deck on the phone, when it was imported. */
  deckOf(listId: string): Promise<{ title: string; languageCode: string; level: string | null } | null>;
}

const defaultDeps: ListSummaryDeps = {
  load: listId => vocabularyListSummaryResource(listId).load(),
  readCached: key => readCachedAny<VocabularyListSummary>([key]),
  store: async (key, value) => {
    setMemoryCache(key, value);
    await writeCacheSnapshot(key, value);
  },
  deckOf: listId => vocabularyImportRepository.findDeckForList(listId),
};

/**
 * A course list's metadata, online or not (platform plan 91, 1.8-158). Asked of the server
 * first and kept; with the server out of reach, the kept copy answers, else the list's deck on
 * the phone — the import wrote the list's language and level into it. A refusal (4xx) stands:
 * the list is not the learner's to read.
 *
 * Without this the list screen asked the server for the language each time, and offline its
 * «Add to My words» and «Add all» did nothing.
 */
export async function loadListSummary(
  listId: string,
  deps: ListSummaryDeps = defaultDeps,
): Promise<VocabularyListSummary> {
  const key = vocabularyListSummaryResource(listId).key;
  try {
    const summary = await deps.load(listId);
    await deps.store(key, summary);
    return summary;
  } catch (e) {
    if (!isServerOutOfReach(e)) throw e;
    const cached = await deps.readCached(key).catch(() => null);
    if (cached) return cached;
    const deck = await deps.deckOf(listId).catch(() => null);
    if (!deck) throw e;
    return {
      id: listId,
      slug: null,
      title: deck.title,
      description: null,
      targetLanguage: deck.languageCode,
      difficultyLevel: deck.level ?? '',
      createdAt: new Date(0).toISOString(),
    };
  }
}
