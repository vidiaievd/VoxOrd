import { getDatabase } from '../db/database';
import { TABLE } from '../db/types';
import { authStore } from '../store/authStore';

/** The FSRS states of a word the learner has got past learning once (platform plan 106, К2). */
const FAMILIAR = ['REVIEW', 'RELEARNING'];

class CardStateRepository {
  /**
   * Whether the learner knows the word already. A platform word is scheduled by the server, so
   * its state is the phone's copy of the server's card; every other word has its own card in
   * `word_progress`. No card at all means a new word.
   */
  async isFamiliar(wordId: number, deckId: number): Promise<boolean> {
    const userId = authStore.getState().user?.id ?? '';
    const result = await getDatabase().execute(
      `SELECT CASE WHEN w.platformItemId IS NOT NULL THEN r.state ELSE wp.fsrsState END AS state
         FROM ${TABLE.WORDS} w
         LEFT JOIN srs_card_replica r
           ON r.userId = ? AND r.contentId = w.platformItemId
          AND COALESCE(r.contentType, 'VOCABULARY_WORD') = 'VOCABULARY_WORD'
         LEFT JOIN ${TABLE.WORD_PROGRESS} wp
           ON wp.wordId = w.id AND wp.deckId = ?
        WHERE w.id = ?
        LIMIT 1;`,
      [userId, deckId, wordId],
    );
    return FAMILIAR.includes(result.rows?.[0]?.state as string);
  }
}

export const cardStateRepository = new CardStateRepository();
