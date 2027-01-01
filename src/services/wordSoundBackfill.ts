import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import { isNetworkError } from '../api/isNetworkError';
import { importVocabularyListById } from '../lib/importVocabularyList';
import { MY_WORDS_DECK_PREFIX } from '../lib/myWordsDeck';
import { currentTranslationLanguage } from '../lib/translationLanguage';
import { vocabularyImportRepository } from '../repositories/VocabularyImportRepository';
import { authStore } from '../store/authStore';

/**
 * The lists put on the phone before words kept their own recording (platform plan 106, К1)
 * are imported once more, so the recording's id is there. The import keeps the learner's
 * progress. «My words» is skipped: its own sync imports it on every change.
 */

export interface BackfillDeps {
  userId(): string | null;
  isDone(userId: string): Promise<boolean>;
  markDone(userId: string): Promise<void>;
  listIds(): Promise<string[]>;
  importList(listId: string): Promise<void>;
}

export async function backfillWordRecordings(deps: BackfillDeps = appDeps): Promise<void> {
  const userId = deps.userId();
  if (!userId || (await deps.isDone(userId))) return;
  for (const listId of await deps.listIds()) {
    if (listId.startsWith(MY_WORDS_DECK_PREFIX)) continue;
    try {
      await deps.importList(listId);
    } catch (e) {
      // Without the network nothing is marked: the next sync starts over.
      if (isNetworkError(e)) throw e;
      // A list withdrawn or closed to this learner keeps what the phone has.
      console.warn(`[WordSounds] List ${listId} not imported again:`, e);
    }
  }
  await deps.markDone(userId);
}

const storage = createAsyncStorage('voxord_word_audio');
const doneKey = (userId: string) => `recordings-imported:${userId}`;

const appDeps: BackfillDeps = {
  userId: () => authStore.getState().user?.id ?? null,
  isDone: async userId => (await storage.getItem(doneKey(userId))) !== null,
  markDone: userId => storage.setItem(doneKey(userId), '1'),
  listIds: () => vocabularyImportRepository.listDeckListIds(''),
  importList: listId => importVocabularyListById(listId, currentTranslationLanguage()),
};
