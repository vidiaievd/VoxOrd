import { getDatabase } from './database';
import { translationJoin } from './translationSql';
import { currentTranslationLanguage } from '../lib/translationLanguage';
import { TABLE } from './types';
import { readCard } from '../srs/cardRow';
import { bucketOf, SQL, type ProgressBucket } from '../srs/dueness';

/**
 * The `word_progress.status` column. Nothing reads it for scheduling any more
 * (Step 9.5 moved every count onto the FSRS card), but the column still exists
 * and the row type still describes it until the migration that drops it.
 */
export type WordStatus = 'new' | 'learned' | 'repeat';

export interface Word {
  id: number;
  word: string;
  translation: string;
  status: 'new' | 'repeat' | 'learned';
  deckId: number;
  languageCode?: string;
  /** The word's own recording (a media asset), when its list has one. */
  audioMediaId?: string | null;
  /** The platform's id of the word; null for a word only this phone has. */
  platformItemId?: string | null;
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'adverb' | 'phrase';
  gender: 'masculine' | 'feminine' | 'neuter' | null;
  ordbokenUrl: string | null;
  imageUrl: string | null;
  forms: { formType: string; form: string }[];
  // scheduling, from the FSRS card (plan Step 9.5)
  bucket: ProgressBucket;
  /** Epoch ms the card comes due, or null when it was never introduced. */
  dueAt: number | null;
  reviewCount: number;
}

/**
 * When the word was last answered on this phone, never first. A platform word's `word_progress`
 * row stays as imported — the server schedules it — so without this the same words would lead
 * every sitting and «Cards per session» would never let the rest of a set be seen.
 */
const LAST_SHOWN = `(SELECT MAX(sr.answeredAt) FROM ${TABLE.SESSION_RESULTS} sr WHERE sr.wordId = w.id)`;

/**
 * The next word to show in a flashcard session.
 *
 * `excludeIds` is a *set*, not a single id, and that matters since Step 9.5:
 * the schedule is now written once at session end, so a word answered earlier
 * in the same sitting is still due and would otherwise come round again and
 * again. The retired per-answer write used to push it into the future
 * immediately, which hid the need for this.
 */
export async function getNextWord(
  deckId: number,
  excludeIds: readonly number[] = [],
  translationLang: string = currentTranslationLanguage(),
): Promise<Word | null> {
  const db = getDatabase();
  const now = Date.now();
  const placeholders = excludeIds.map(() => '?').join(', ');

  // Never-introduced words and due cards both qualify; a card scheduled into
  // the future does not. New words come first, then the most overdue — the
  // same shape as the retired ordering (lowest stage first, then least
  // reviewed), now expressed in the card's own terms.
  const result = await db.execute(
    `SELECT
       w.id, w.word, w.languageCode, w.audioMediaId, w.platformItemId,
       w.partOfSpeech, w.gender, w.ordbokenUrl, w.imageUrl,
       t.translation,
       wp.status,
       wp.reviewCount,
       wp.fsrsState, wp.fsrsStability, wp.fsrsDifficulty, wp.fsrsDueAt,
       wp.fsrsReps, wp.fsrsLapses, wp.fsrsElapsedDays, wp.fsrsScheduledDays,
       wp.fsrsLearningSteps, wp.fsrsLastReviewedAt, wp.fsrsProfileId
     FROM ${TABLE.WORDS} w
     JOIN ${TABLE.DECK_WORDS}    dw ON dw.wordId = w.id AND dw.deckId = ?
     ${translationJoin()}
     LEFT JOIN ${TABLE.WORD_PROGRESS} wp
       ON wp.wordId = w.id AND wp.deckId = ?
     WHERE ${excludeIds.length > 0 ? `w.id NOT IN (${placeholders})` : '1 = 1'}
       AND (wp.wordId IS NULL OR ${SQL.isNew('wp')} OR ${SQL.isDue('wp')})
     ORDER BY
       CASE WHEN wp.wordId IS NULL OR ${SQL.isNew('wp')} THEN 0 ELSE 1 END ASC,
       wp.fsrsDueAt ASC,
       COALESCE(wp.reviewCount, 0) ASC,
       ${LAST_SHOWN} ASC
     LIMIT 1;`,
    [deckId, translationLang, deckId, ...excludeIds, now],
  );

  const row = result.rows?.[0];
  if (!row) return null;

  const card = readCard(row);

  return {
    id: row.id as number,
    word: row.word as string,
    translation: row.translation as string,
    status: (row.status ?? 'new') as Word['status'],
    deckId,
    languageCode: row.languageCode as string,
    audioMediaId: row.audioMediaId as string | null,
    platformItemId: row.platformItemId as string | null,
    partOfSpeech: row.partOfSpeech as Word['partOfSpeech'],
    gender: row.gender as Word['gender'],
    ordbokenUrl: row.ordbokenUrl as string | null,
    imageUrl: row.imageUrl as string | null,
    forms: await getWordForms(row.id as number),
    bucket: bucketOf(card),
    dueAt: card?.dueAt ?? null,
    reviewCount: (row.reviewCount ?? 0) as number,
  };
}

export async function getWordForms(wordId: number): Promise<Word['forms']> {
  const result = await getDatabase().execute(
    `SELECT formType, form FROM ${TABLE.WORD_FORMS} WHERE wordId = ?;`,
    [wordId],
  );
  return (result.rows ?? []).map(f => ({ formType: f.formType as string, form: f.form as string }));
}

/** How many words `getNextWord` has to hand out now: the same joins, the same filter. */
export async function countWaitingWords(
  deckId: number,
  translationLang: string = currentTranslationLanguage(),
): Promise<number> {
  const result = await getDatabase().execute(
    `SELECT COUNT(DISTINCT w.id) AS waiting
     FROM ${TABLE.WORDS} w
     JOIN ${TABLE.DECK_WORDS} dw ON dw.wordId = w.id AND dw.deckId = ?
     ${translationJoin()}
     LEFT JOIN ${TABLE.WORD_PROGRESS} wp
       ON wp.wordId = w.id AND wp.deckId = ?
     WHERE wp.wordId IS NULL OR ${SQL.isNew('wp')} OR ${SQL.isDue('wp')};`,
    [deckId, translationLang, deckId, Date.now()],
  );
  return (result.rows?.[0]?.waiting as number | undefined) ?? 0;
}

/**
 * The words `getNextWord` will hand out after the one on screen, as far as their sound goes —
 * what the card screen fetches ahead (platform plan 106, Р3). The same order, the same filter.
 */
export async function getUpcomingSounds(
  deckId: number,
  excludeIds: readonly number[],
  limit: number,
): Promise<{ text: string; language: string; audioMediaId: string | null }[]> {
  const db = getDatabase();
  const placeholders = excludeIds.map(() => '?').join(', ');
  const result = await db.execute(
    `SELECT w.word, w.languageCode, w.audioMediaId
     FROM ${TABLE.WORDS} w
     JOIN ${TABLE.DECK_WORDS} dw ON dw.wordId = w.id AND dw.deckId = ?
     LEFT JOIN ${TABLE.WORD_PROGRESS} wp
       ON wp.wordId = w.id AND wp.deckId = ?
     WHERE ${excludeIds.length > 0 ? `w.id NOT IN (${placeholders})` : '1 = 1'}
       AND (wp.wordId IS NULL OR ${SQL.isNew('wp')} OR ${SQL.isDue('wp')})
     ORDER BY
       CASE WHEN wp.wordId IS NULL OR ${SQL.isNew('wp')} THEN 0 ELSE 1 END ASC,
       wp.fsrsDueAt ASC,
       COALESCE(wp.reviewCount, 0) ASC,
       ${LAST_SHOWN} ASC
     LIMIT ?;`,
    [deckId, deckId, ...excludeIds, Date.now(), limit],
  );
  return (result.rows ?? []).map(r => ({
    text: r.word as string,
    language: r.languageCode as string,
    audioMediaId: r.audioMediaId as string | null,
  }));
}
