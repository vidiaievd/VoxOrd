import { getDatabase } from '../db/database';
import { translationJoin } from '../db/translationSql';
import { scopeWordsJoin, type DrillScope } from './drillScope';
import { currentTranslationLanguage } from '../lib/translationLanguage';
import { TABLE } from '../db/types';
import { SpellingQuestion } from '../hooks/useSpelling';

const QUESTION_COUNT = 7;

/**
 * Phrases are excluded from the spelling drill.
 *
 * Typing a whole phrase letter-perfect is a memory test, not a spelling test:
 * seeded entries reach 31 characters (`Alle som er bosatt i Norge, ...`), and
 * with the grader's rule 3 a phrase that cannot realistically be typed would
 * reset its FSRS schedule every session. Phrases are still drilled in
 * quiz/listening, where recognition is the right measure. Decided with the
 * user, 2026-07-27.
 */
const EXCLUDED_PART_OF_SPEECH = 'phrase';

function buildHint(word: string): string {
  return word
    .split('')
    .map((char, index) => {
      if (index === 0) return char;
      if (char === ' ') return ' ';
      return '_';
    })
    .join('');
}

class SpellingRepository {
  async getQuestionsForDeck(
    scope: DrillScope,
    translationLang: string = currentTranslationLanguage(),
    overrideWordIds?: number[],
  ): Promise<SpellingQuestion[]> {
    const db = getDatabase();

    const wordFilter =
      overrideWordIds && overrideWordIds.length > 0
        ? `AND w.id IN (${overrideWordIds.join(',')})`
        : '';

    const limit = overrideWordIds?.length ?? QUESTION_COUNT;

    const drilled = scopeWordsJoin(scope);
    const result = await db.execute(
      `SELECT
         w.id     AS wordId,
         w.word,
         t.translation,
         COALESCE(wms.strength, -1.0) AS strength
       FROM ${TABLE.WORDS}        w
       ${drilled.sql}
       ${translationJoin()}
       LEFT JOIN word_mode_strength wms
         ON wms.wordId = w.id AND wms.deckId = dw.deckId AND wms.exerciseType = 'spelling'
       WHERE (w.partOfSpeech IS NULL OR w.partOfSpeech != ?)
       ${wordFilter}
       ORDER BY strength ASC, RANDOM()
       LIMIT ?;`,
      [...drilled.params, translationLang, EXCLUDED_PART_OF_SPEECH, limit],
    );

    return (result.rows ?? []).map(row => ({
      wordId: row.wordId as number,
      word: row.word as string,
      translation: row.translation as string,
      hint: buildHint(row.word as string),
    }));
  }
}

export const spellingRepository = new SpellingRepository();
