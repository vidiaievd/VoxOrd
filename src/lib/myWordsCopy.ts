import { isServerOutOfReach } from '../api/isNetworkError';
import { listMyWords, type PersonalWord } from '../api/personalVocabulary';
import { authStore } from '../store/authStore';
import { readCacheSnapshot, writeCacheSnapshot } from './swrCache';

/**
 * The phone's copy of «My words» (platform plan 91, 1.8-158): the last list the server gave,
 * per learner and translation language. Offline it stands in for the server — the «My words»
 * screen, the Practice tile and a course list's bookmarks read it instead of going blank.
 * Words added since, still in the capture queue, are the caller's to add.
 */

function copyKey(userId: string, translationLanguage: string): string {
  return `my-words:${userId}:${translationLanguage}`;
}

function currentUserId(): string | null {
  return authStore.getState().user?.id ?? null;
}

/** Keeps the whole list as the copy. Only a whole list: a filtered one would shrink it. */
export async function keepMyWords(
  translationLanguage: string,
  words: PersonalWord[],
): Promise<void> {
  const userId = currentUserId();
  if (!userId) return;
  await writeCacheSnapshot(copyKey(userId, translationLanguage), words);
}

/** The copy, or null when the phone never had the list in this language. */
export async function readMyWordsCopy(translationLanguage: string): Promise<PersonalWord[] | null> {
  const userId = currentUserId();
  if (!userId) return null;
  return readCacheSnapshot<PersonalWord[]>(copyKey(userId, translationLanguage));
}

export interface MyWordsRead {
  words: PersonalWord[];
  /** True when the server was out of reach and the copy answered. */
  fromCopy: boolean;
}

/**
 * `GET /personal-vocabulary`, else the copy when the server is out of reach. A refusal (4xx)
 * stands, and so does a server that cannot be reached with no copy to give.
 */
export async function listMyWordsOrCopy(params: {
  translationLanguage: string;
  targetLanguage?: string;
}): Promise<MyWordsRead> {
  try {
    const words = await listMyWords(params);
    if (params.targetLanguage === undefined) {
      await keepMyWords(params.translationLanguage, words);
    }
    return { words, fromCopy: false };
  } catch (e) {
    if (!isServerOutOfReach(e)) throw e;
    const copy = await readMyWordsCopy(params.translationLanguage);
    if (!copy) throw e;
    const words =
      params.targetLanguage === undefined
        ? copy
        : copy.filter(w => w.targetLanguage === params.targetLanguage);
    return { words, fromCopy: true };
  }
}
