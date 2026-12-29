import { getDatabase } from '../db/database';
import { translationJoin } from '../db/translationSql';
import { currentTranslationLanguage } from '../lib/translationLanguage';
import { TABLE } from '../db/types';
import { DeepSessionWord } from '../hooks/useDeepSession';

class DeepSessionRepository {
  async loadWordsForDeck(
    deckId: number,
    limit: number,
    translationLang: string = currentTranslationLanguage(),
  ): Promise<DeepSessionWord[]> {
    const db = getDatabase();

    const result = await db.execute(
      `SELECT
         w.id          AS wordId,
         w.word,
         w.languageCode,
         w.audioMediaId,
         w.platformItemId,
         w.partOfSpeech,
         w.gender,
         t.translation
       FROM ${TABLE.WORDS}        w
       JOIN ${TABLE.DECK_WORDS}   dw ON dw.wordId = w.id AND dw.deckId = ?
       ${translationJoin()}
       ORDER BY RANDOM()
       LIMIT ?;`,
      [deckId, translationLang, limit],
    );

    return (result.rows ?? []).map(r => ({
      wordId: r.wordId as number,
      word: r.word as string,
      translation: r.translation as string,
      languageCode: r.languageCode as string,
      audioMediaId: r.audioMediaId as string | null,
      platformItemId: r.platformItemId as string | null,
      partOfSpeech: r.partOfSpeech as string | null,
      gender: r.gender as string | null,
    }));
  }

  async loadWordsByIds(
    wordIds: number[],
    translationLang: string = currentTranslationLanguage(),
  ): Promise<DeepSessionWord[]> {
    if (wordIds.length === 0) return [];

    const db = getDatabase();

    const result = await db.execute(
      `SELECT
         w.id          AS wordId,
         w.word,
         w.languageCode,
         w.audioMediaId,
         w.platformItemId,
         w.partOfSpeech,
         w.gender,
         t.translation
       FROM ${TABLE.WORDS}        w
       ${translationJoin()}
       WHERE w.id IN (${wordIds.join(',')})
       ORDER BY RANDOM();`,
      [translationLang],
    );

    return (result.rows ?? []).map(r => ({
      wordId: r.wordId as number,
      word: r.word as string,
      translation: r.translation as string,
      languageCode: r.languageCode as string,
      audioMediaId: r.audioMediaId as string | null,
      platformItemId: r.platformItemId as string | null,
      partOfSpeech: r.partOfSpeech as string | null,
      gender: r.gender as string | null,
    }));
  }
}

export const deepSessionRepository = new DeepSessionRepository();
