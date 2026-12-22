import { getDatabase } from '../db/database';
import { DeckUserStatus } from '../db/types';
import { LEARNED_STABILITY_DAYS, SQL } from '../srs/dueness';
import { MY_WORDS_DECK_PREFIX } from '../lib/myWordsDeck';

export interface Deck {
  id: number;
  title: string;
  icon: string;
  level: string | null;
  groupId: number | null;
  totalWords: number;
  learnedWords: number;
  newWords: number;
  repeatWords: number;
  isFavorite: boolean;
  status: DeckUserStatus;
  // startedAt: number | null;
  // completedAt: number | null;
  languageCode: string; //TODO fix with language groups
  sortOrder: number;
  /**
   * Whose schedule the counts are (platform plan 91, 1.8-162, Г): a set of platform words — a
   * course list or «My words» — is scheduled by the server, and its counts come from the
   * phone's copy of the learner's cards; a set of the learner's own words keeps its local FSRS.
   */
  schedule: 'server' | 'local';
  /** A server set's next due card (epoch ms) when none is due now; null otherwise. */
  nextDueAt: number | null;
  /**
   * The set of the learner's «My words» (`personal:<language>`). Practice does not list it among
   * the word sets: its own «My words» row stands for it (platform plan 91, 1.8-180).
   */
  isMyWords: boolean;
 }

/** Server counts of one platform set, from `srs_card_replica`. */
interface ServerCounts {
  totalWords: number;
  learnedWords: number;
  newWords: number;
  repeatWords: number;
  nextDueAt: number | null;
}

const emptyServerCounts: ServerCounts = {
  totalWords: 0,
  learnedWords: 0,
  newWords: 0,
  repeatWords: 0,
  nextDueAt: null,
};

class DeckRepository {
  /**
   * Every set with its counts. `replicaUserId` — the signed-in learner, whose copy of the
   * server's cards counts the platform sets; without one they count as never studied.
   */
  async getAll(replicaUserId: string | null = null): Promise<Deck[]> {
    const db = getDatabase();
    // Counts come from the FSRS card, not from the retired `status` column
    // (plan Step 9.5). `repeatWords` therefore now means "due now" where it
    // used to mean "at stage 1-3" — the deliberate behaviour change, since it
    // is what Home's study-now number is built from.
    const result = await db.execute(`
      SELECT
        d.id,
        d.title,
        d.icon,
        d.level,
        d.groupId,
        d.languageCode,
        d.sortOrder,
        d.platformListId,
        COUNT(wp.wordId)                                       AS totalWords,
        SUM(CASE WHEN ${SQL.isLearned('wp')} THEN 1 ELSE 0 END) AS learnedWords,
        SUM(CASE WHEN ${SQL.isNew('wp')}     THEN 1 ELSE 0 END) AS newWords,
        SUM(CASE WHEN ${SQL.isDue('wp')}     THEN 1 ELSE 0 END) AS repeatWords,
        COALESCE(dus.isFavorite,  0)                           AS isFavorite,
        COALESCE(dus.status,     'new')                        AS deckStatus,
        dus.startedAt,
        dus.completedAt
      FROM decks d
      LEFT JOIN word_progress      wp  ON wp.deckId  = d.id
      LEFT JOIN deck_user_settings dus ON dus.deckId = d.id
      GROUP BY d.id
      ORDER BY
        COALESCE(dus.isFavorite, 0) DESC,
        d.sortOrder ASC,
        d.createdAt ASC;
    `, [Date.now()]);

    const server = await this.serverCounts(replicaUserId);
    return (result.rows ?? []).map((row) => {
      const deck: Deck = {
      id:           row.id           as number,
      title:        row.title        as string,
      icon:         row.icon         as string,
      level:        row.level        as string | null,
      groupId:      row.groupId      as number | null,
      totalWords:   (row.totalWords   as number) ?? 0,
      learnedWords: (row.learnedWords as number) ?? 0,
      newWords:     (row.newWords     as number) ?? 0,
      repeatWords:  (row.repeatWords  as number) ?? 0,
      isFavorite:   row.isFavorite   === 1,
      status:       row.deckStatus   as DeckUserStatus,
      // startedAt:    row.startedAt    as number | null,
      // completedAt:  row.completedAt  as number | null,
      languageCode: row.languageCode as string,
      sortOrder:    row.sortOrder    as number,
      schedule:     row.platformListId ? 'server' : 'local',
      nextDueAt:    null,
      isMyWords:    String(row.platformListId ?? '').startsWith(MY_WORDS_DECK_PREFIX),
      };
      if (deck.schedule === 'local') return deck;
      return { ...deck, ...(server.get(deck.id) ?? emptyServerCounts) };
    });
  }

  /**
   * The platform sets' counts by the server's schedule — the rules of the copy's `dueSplit`
   * (`dueRows`): «чекають» is every card not suspended whose due time has come, NEW
   * included (the review session takes it); «нових» is a word with no card yet, or a NEW card
   * not due; «вивчено» a reviewed card the schedule puts a few days out — the local rule's
   * threshold. Matched by the word's platform item id, as the review session matches them.
   */
  private async serverCounts(userId: string | null): Promise<Map<number, ServerCounts>> {
    const db = getDatabase();
    const now = Date.now();
    const result = await db.execute(
      `SELECT
         dw.deckId,
         COUNT(*) AS totalWords,
         SUM(CASE WHEN r.cardId IS NOT NULL AND r.state != 'SUSPENDED' AND r.dueAt <= ?
                  THEN 1 ELSE 0 END) AS repeatWords,
         SUM(CASE WHEN r.cardId IS NULL OR (r.state = 'NEW' AND r.dueAt > ?)
                  THEN 1 ELSE 0 END) AS newWords,
         SUM(CASE WHEN r.state NOT IN ('NEW', 'SUSPENDED') AND r.dueAt > ? AND r.stability >= ?
                  THEN 1 ELSE 0 END) AS learnedWords,
         MIN(CASE WHEN r.state != 'SUSPENDED' AND r.dueAt > ? THEN r.dueAt END) AS nextDueAt
       FROM deck_words dw
       JOIN decks d ON d.id = dw.deckId AND d.platformListId IS NOT NULL
       JOIN words w ON w.id = dw.wordId
       LEFT JOIN srs_card_replica r
         ON r.userId = ? AND r.contentId = w.platformItemId
        AND COALESCE(r.contentType, 'VOCABULARY_WORD') = 'VOCABULARY_WORD'
       GROUP BY dw.deckId;`,
      [now, now, now, LEARNED_STABILITY_DAYS, now, userId ?? ''],
    );

    const counts = new Map<number, ServerCounts>();
    for (const row of result.rows ?? []) {
      const repeatWords = (row.repeatWords as number) ?? 0;
      counts.set(row.deckId as number, {
        totalWords: (row.totalWords as number) ?? 0,
        learnedWords: (row.learnedWords as number) ?? 0,
        newWords: (row.newWords as number) ?? 0,
        repeatWords,
        nextDueAt: repeatWords > 0 ? null : ((row.nextDueAt as number | null) ?? null),
      });
    }
    return counts;
  }

  async toggleFavorite(deckId: number, current: boolean): Promise<void> {
    const db = getDatabase();
    await db.execute(
      'UPDATE deck_user_settings SET isFavorite = ? WHERE deckId = ?;',
      [current ? 0 : 1, deckId]
    );
  }

  async updateStatus(
    deckId: number,
    status: DeckUserStatus
  ): Promise<void> {
    const db = getDatabase();
    const now = Date.now();

    const startedAt   = status === 'in_progress' ? now : null;
    const completedAt = status === 'completed'   ? now : null;

    await db.execute(
      `UPDATE deck_user_settings
       SET status = ?, startedAt = COALESCE(startedAt, ?), completedAt = ?
       WHERE deckId = ?;`,
      [status, startedAt, completedAt, deckId]
    );
  }

  // Mark deck as started when user begins a session
  async markAsStarted(deckId: number, currentStatus: DeckUserStatus): Promise<void> {
    if (currentStatus !== 'new') return;
    await this.updateStatus(deckId, 'in_progress');
  }
}

export const deckRepository = new DeckRepository();