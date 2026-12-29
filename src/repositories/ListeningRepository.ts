import { getDatabase } from '../db/database';
import { translationJoin } from '../db/translationSql';
import { scopeDecksJoin, scopeWordsJoin, type DrillScope } from './drillScope';
import { currentTranslationLanguage } from '../lib/translationLanguage';
import { TABLE } from '../db/types';
import { ListeningQuestion } from '../hooks/useListening';

const QUESTION_COUNT = 7;
const OPTIONS_COUNT = 4;
/**
 * A question needs the answer plus at least one distractor to be answerable.
 * Anything below that is not a question, so such a word is dropped instead.
 */
const MIN_OPTIONS_COUNT = 2;
/** Upper bound on the dictionary-wide top-up query — a few spares are enough. */
const GLOBAL_DISTRACTOR_LIMIT = 30;

interface PoolEntry {
  wordId: number;
  translation: string;
}

const shuffled = <T>(items: T[]): T[] => [...items].sort(() => Math.random() - 0.5);

/**
 * Builds one question's options, or `null` when the dictionary cannot supply a
 * single usable distractor.
 *
 * Translations equal to the answer are skipped rather than counted: pulling
 * distractors from outside the deck makes a synonym collision plausible, and
 * two correct-looking options is worse than one fewer option.
 */
function pickOptions(
  target: { wordId: number; translation: string },
  distractorPool: PoolEntry[],
): string[] | null {
  const seen = new Set([target.translation]);
  const distractors: string[] = [];

  for (const candidate of shuffled(distractorPool)) {
    if (candidate.wordId === target.wordId) continue;
    if (seen.has(candidate.translation)) continue;
    seen.add(candidate.translation);
    distractors.push(candidate.translation);
    if (distractors.length === OPTIONS_COUNT - 1) break;
  }

  if (distractors.length < MIN_OPTIONS_COUNT - 1) return null;

  return shuffled([target.translation, ...distractors]);
}

class ListeningRepository {
  async getQuestionsForDeck(
    scope: DrillScope,
    translationLang: string = currentTranslationLanguage(),
    overrideWordIds?: number[],
  ): Promise<ListeningQuestion[]> {
    const db = getDatabase();

    // NOTE: this must land in a real WHERE clause. It used to be interpolated
    // directly after the LEFT JOIN's ON condition, which made it part of that
    // condition — and a LEFT JOIN's ON never filters the left table, so the
    // override silently had no effect and the exercise drilled arbitrary deck
    // words. The `WHERE 1 = 1` below exists so this can always be appended.
    const wordFilter =
      overrideWordIds && overrideWordIds.length > 0
        ? `AND w.id IN (${overrideWordIds.join(',')})`
        : '';

    const limit = overrideWordIds?.length ?? QUESTION_COUNT;

    const drilled = scopeWordsJoin(scope);
    const poolResult = await db.execute(
      `SELECT DISTINCT
         w.id     AS wordId,
         w.word,
         w.languageCode,
         w.audioMediaId,
         t.translation,
         COALESCE(wms.strength, -1.0) AS strength
       FROM ${TABLE.WORDS}        w
       ${drilled.sql}
       ${translationJoin()}
       LEFT JOIN word_mode_strength wms
         ON wms.wordId = w.id AND wms.deckId = dw.deckId AND wms.exerciseType = 'listening'
       WHERE 1 = 1
       ${wordFilter}
       ORDER BY strength ASC, RANDOM()
       LIMIT ?;`,
      [...drilled.params, translationLang, limit],
    );

    const pool = (poolResult.rows ?? []).map(row => ({
      wordId: row.wordId as number,
      word: row.word as string,
      languageCode: row.languageCode as string,
      audioMediaId: row.audioMediaId as string | null,
      translation: row.translation as string,
    }));

    if (pool.length === 0) return [];

    // Distractors come from the scope's decks first, so the options stay topical. A deck
    // too small to fill four options used to bail out with an empty question
    // list — the exercise then opened and closed instantly, with nothing telling
    // the user a phase had been skipped. Two-word personal sets became a routine
    // case once Deep Session started running on them, so the rest of the user's
    // dictionary now tops the deck up instead.
    const deckPool = overrideWordIds
      ? await this.loadDistractorPool(scope, translationLang)
      : pool;

    const distractorPool =
      deckPool.length >= OPTIONS_COUNT
        ? deckPool
        : [
            ...deckPool,
            ...(await this.loadGlobalDistractors(
              translationLang,
              deckPool.map(p => p.wordId),
            )),
          ];

    const questions: ListeningQuestion[] = [];

    for (const target of pool) {
      const options = pickOptions(target, distractorPool);
      // Only reachable when the whole dictionary holds no other translation —
      // a one-word install. Dropping the word keeps every returned question
      // answerable.
      if (!options) continue;

      questions.push({
        wordId: target.wordId,
        word: target.word,
        languageCode: target.languageCode,
        audioMediaId: target.audioMediaId,
        correctAnswer: target.translation,
        options,
      });
    }

    return questions;
  }

  private async loadDistractorPool(
    scope: DrillScope,
    translationLang: string,
  ): Promise<PoolEntry[]> {
    const db = getDatabase();

    const decks = scopeDecksJoin(scope);

    const result = await db.execute(
      `SELECT DISTINCT
         w.id          AS wordId,
         t.translation
       FROM ${TABLE.WORDS}        w
       ${decks.sql}
       ${translationJoin()}
       ORDER BY RANDOM();`,
      [...decks.params, translationLang],
    );

    return (result.rows ?? []).map(row => ({
      wordId: row.wordId as number,
      translation: row.translation as string,
    }));
  }

  /**
   * Distractors from anywhere in the user's dictionary, for decks too small to
   * supply their own. Off-topic options make a question easier than a topical
   * set would, which is the price of the exercise running at all.
   */
  private async loadGlobalDistractors(
    translationLang: string,
    excludeWordIds: number[],
  ): Promise<PoolEntry[]> {
    const db = getDatabase();

    const exclusion =
      excludeWordIds.length > 0
        ? `AND w.id NOT IN (${excludeWordIds.join(',')})`
        : '';

    const result = await db.execute(
      `SELECT DISTINCT
         w.id          AS wordId,
         t.translation
       FROM ${TABLE.WORDS}        w
       ${translationJoin()}
       WHERE 1 = 1
       ${exclusion}
       ORDER BY RANDOM()
       LIMIT ?;`,
      [translationLang, GLOBAL_DISTRACTOR_LIMIT],
    );

    return (result.rows ?? []).map(row => ({
      wordId: row.wordId as number,
      translation: row.translation as string,
    }));
  }
}

export const listeningRepository = new ListeningRepository();
