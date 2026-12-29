import { getDatabase } from '../db/database';
import { TABLE } from '../db/types';
import type { LinkedWordRow, WordDeck } from '../lib/courseReviewSet';

/**
 * Read-only lookups that bridge the server's SRS due queue to the local word
 * database.
 *
 * Scope note: ground rule #1 keeps course code out of `src/repositories/`,
 * with the linkage work agreed as the exception (the same one Phase 5.2's
 * importer was built under). This file only ever SELECTs — nothing here writes
 * to the word database, and no existing repository is modified.
 *
 * The join key is `words.platformItemId` (migration v8/v9), which holds the
 * platform vocabulary *item* id — exactly what a VOCABULARY_WORD card carries
 * as `contentId`. The SRS `cardId` itself is deliberately not stored: it lives
 * in session memory only, so the device never keeps a stale second copy of
 * server truth (decided with the user, 2026-07-27).
 */
class CourseReviewRepository {
  /**
   * Every imported course word, one row per deck it is linked to (a course
   * list's and «My words» alike), with the deck's list id and language.
   *
   * Words are matched to due cards in memory rather than by pushing the card
   * ids into SQL: the due queue is small (server default 20, capped at 100)
   * and this keeps the resolution logic pure and unit-tested.
   */
  async getLinkedWords(): Promise<LinkedWordRow[]> {
    const db = getDatabase();
    const result = await db.execute(
      `SELECT w.id AS wordId, dw.deckId, w.platformItemId,
              d.platformListId AS deckListId, d.languageCode AS deckLanguage
       FROM ${TABLE.WORDS} w
       JOIN ${TABLE.DECK_WORDS} dw ON dw.wordId = w.id
       JOIN ${TABLE.DECKS} d ON d.id = dw.deckId
       WHERE w.platformItemId IS NOT NULL
       ORDER BY dw.deckId, w.id;`,
    );

    return (result.rows ?? []).map((row) => ({
      wordId: row.wordId as number,
      deckId: row.deckId as number,
      platformItemId: row.platformItemId as string,
      deckListId: (row.deckListId as string | null) ?? null,
      deckLanguage: (row.deckLanguage as string | null) ?? '',
    }));
  }

  /**
   * Other words of the set's decks, used to pad a due set of 1-3 words up to
   * the four the multiple-choice modes need to build a question at all.
   *
   * Weakest first, so the filler is at least the most useful filler available.
   * A word in two of the decks comes once, under the first deck listed. The
   * caller drops any that collide with a due word (`buildReviewSet`), so a
   * generous limit is fine; `excludeWordIds` is only an optimisation.
   */
  async getPaddingCandidates(
    deckIds: number[],
    excludeWordIds: number[],
    limit: number,
  ): Promise<WordDeck[]> {
    if (limit <= 0 || deckIds.length === 0) return [];
    const db = getDatabase();

    // Ids come from SQLite, never from user input, so interpolating the IN
    // lists is safe here — the same pattern the exercise repositories use.
    const exclusion =
      excludeWordIds.length > 0 ? `AND w.id NOT IN (${excludeWordIds.join(',')})` : '';
    const deckOrder = deckIds.map((id, i) => `WHEN ${id} THEN ${i}`).join(' ');

    const result = await db.execute(
      `SELECT w.id AS wordId,
              MIN(CASE dw.deckId ${deckOrder} END) AS deckRank
       FROM ${TABLE.WORDS} w
       JOIN ${TABLE.DECK_WORDS} dw ON dw.wordId = w.id AND dw.deckId IN (${deckIds.join(',')})
       LEFT JOIN ${TABLE.WORD_MODE_STRENGTH} wms
         ON wms.wordId = w.id AND wms.deckId = dw.deckId
         -- How a word is said is not whether it is known (platform plan 106, Р7); the marks of this
         -- mode left on phones came from comparing letters and are not read.
         AND wms.exerciseType != 'pronunciation'
       WHERE 1 = 1
       ${exclusion}
       GROUP BY w.id
       ORDER BY COALESCE(MIN(wms.strength), -1.0) ASC, RANDOM()
       LIMIT ?;`,
      [limit],
    );

    return (result.rows ?? []).map((row) => ({
      wordId: row.wordId as number,
      deckId: deckIds[row.deckRank as number],
    }));
  }
}

export const courseReviewRepository = new CourseReviewRepository();
