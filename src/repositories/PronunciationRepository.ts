import { getDatabase } from '../db/database';
import type { Word } from '../db/words';
import { translationJoin } from '../db/translationSql';
import { currentTranslationLanguage } from '../lib/translationLanguage';

/** A word of the pronunciation mode: what is shown, said by the sample and sent to be checked. */
export type PronunciationWord = Pick<
  Word,
  'id' | 'word' | 'translation' | 'languageCode' | 'audioMediaId' | 'platformItemId' | 'partOfSpeech' | 'gender'
>;

/** Words of a set, in no order. Nothing is written back: a score says nothing about memory (Р7). */
export async function getPronunciationWords(
  deckId: number,
  limit: number = 20,
  translationLang: string = currentTranslationLanguage(),
): Promise<PronunciationWord[]> {
  const result = await getDatabase().execute(
    `SELECT
       w.id, w.word, w.languageCode, w.audioMediaId, w.platformItemId,
       w.partOfSpeech, w.gender, t.translation
     FROM words w
     JOIN deck_words dw ON dw.wordId = w.id
     ${translationJoin()}
     WHERE dw.deckId = ?
     ORDER BY RANDOM()
     LIMIT ?;`,
    [translationLang, deckId, limit],
  );
  return (result.rows ?? []).map(row => ({
    id: row.id as number,
    word: row.word as string,
    translation: row.translation as string,
    languageCode: row.languageCode as string | undefined,
    audioMediaId: row.audioMediaId as string | null,
    platformItemId: row.platformItemId as string | null,
    partOfSpeech: row.partOfSpeech as Word['partOfSpeech'],
    gender: row.gender as Word['gender'],
  }));
}
