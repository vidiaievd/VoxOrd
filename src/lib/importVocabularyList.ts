import { translate } from '../i18n';
import { buildImportPlan } from '../repositories/vocabularyImportMapping';
import { vocabularyImportRepository } from '../repositories/VocabularyImportRepository';
import { vocabularyListResource } from './courseResources';
import { loadListSummary } from './vocabularyListSummary';
import { MY_WORDS_DECK_PREFIX } from './myWordsDeck';
import { syncMyWords } from './myWordsSync';

/**
 * Puts one platform vocabulary list on the phone as a deck — what «Зберегти» of a
 * missing list does, without the button (platform plan 91, 1.8-162, В): the review
 * session imports the lists its due words sit in before it is built. «My words»
 * is brought in by its own sync. Throws when the list cannot be read.
 */
export async function importVocabularyListById(
  listId: string,
  translationLanguage: string,
): Promise<void> {
  if (listId.startsWith(MY_WORDS_DECK_PREFIX)) {
    await syncMyWords(translationLanguage);
    return;
  }
  const [reader, list] = await Promise.all([
    vocabularyListResource(listId, translationLanguage).load(),
    loadListSummary(listId),
  ]);
  const plan = buildImportPlan(list, reader, translationLanguage);
  await vocabularyImportRepository.importList(plan, {
    coursesGroupTitle: translate('vocabulary.coursesGroup'),
  });
}
