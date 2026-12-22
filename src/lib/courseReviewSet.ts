import type { SrsCard, SrsCardState } from '../api/srs';
import { MY_WORDS_DECK_PREFIX } from './myWordsDeck';

/**
 * Turns the server's global due queue into one review session the word
 * exercises can be driven with (platform plan 91, 1.8-162, А).
 *
 * Why this shape:
 *
 * 1. **The join key is `platformItemId`, held in memory.** A VOCABULARY_WORD
 *    card's `contentId` is the platform vocabulary *item* id, which the importer
 *    stores on the local row (`words.platformItemId`). A due card maps to a
 *    local word with a lookup, and the `cardId` lives only for the duration of
 *    the session (decided with the user, 2026-07-27).
 *
 * 2. **One session takes every due word, in the server's order** — up to
 *    `REVIEW_SESSION_SIZE`. It used to be one deck per session (the exercise
 *    queries joined `deck_words ON deckId = ?`), so a queue spread over many
 *    units took a dozen short sessions to clear. The modes now take words by id;
 *    a word's deck only says where its distractors and its mode strength come
 *    from (`wordDecks`).
 *
 * 3. **A word sits in one row but may be linked to several decks** — a course
 *    list's and «My words» (`personal:<language>`). Its deck is chosen
 *    deterministically: the deck of the card's own list (`front.listId`), else
 *    a course deck before «My words», lowest id first. Never by row order.
 *
 * 4. **Small sets need padding.** `QuizRepository`/`ListeningRepository` need
 *    four options; a set of 1–3 due words is padded with other words of the
 *    set's decks. Padding is drilled but **never graded**.
 *
 * 5. **One language per session.** The phases speak and offer letters in one
 *    language, so the session keeps the words of the first due word's
 *    language; the rest wait for the next round («Ще N»).
 *
 * No I/O here. Padding candidates are fetched by `CourseReviewRepository`.
 */

/**
 * Below this, `QuizRepository` / `ListeningRepository` cannot build a
 * four-option question.
 */
export const MIN_POOL_SIZE = 4;

/** Words in one session: ≈ 60–80 answers over the phases, 8–10 minutes. */
export const REVIEW_SESSION_SIZE = 20;

/** A local word row carrying its platform linkage, one row per deck it is in. */
export interface LinkedWordRow {
  wordId: number;
  deckId: number;
  platformItemId: string;
  /** The deck's platform list id — a course list, or `personal:<language>`. */
  deckListId: string | null;
  /** The deck's (target) language. */
  deckLanguage: string;
}

/** A due server card successfully matched to a local word. */
export interface CourseDueWord {
  cardId: string;
  wordId: number;
  /** The deck the word is drilled under — distractors, mode strength. */
  deckId: number;
  languageCode: string;
  state: SrsCardState;
  /** The server's word text — used for logging and for NEW-card previews. */
  word: string;
}

/** A word of the session and the deck it is drilled under. */
export interface WordDeck {
  wordId: number;
  deckId: number;
}

export interface CourseReviewSet {
  /** Cards to be graded and reviewed at the end of the session. */
  due: CourseDueWord[];
  /** Words mixed in only to make 4-option modes buildable. Not graded. */
  padWordIds: number[];
  /** What to pass to the exercise hooks as `overrideWordIds`. */
  wordIds: number[];
  /** Every word of `wordIds` with its deck — the modes' scope. */
  wordDecks: WordDeck[];
  /** The language the session's words are in (speech, special letters). */
  languageCode: string;
}

export interface ResolvedDueWords {
  /** Drillable due words, in the queue's order, one per word. */
  resolved: CourseDueWord[];
  /**
   * Due cards whose vocabulary item is not in any local deck — the list was
   * never imported, or was imported before the word was added upstream.
   */
  unresolvedCardIds: string[];
  /** The vocabulary lists those unresolved cards belong to (deduped). */
  unresolvedListIds: string[];
  /** How many of those cards each list holds. */
  unresolvedCountByList: Record<string, number>;
}

export interface ResolveOptions {
  /**
   * Only words linked to this deck, drilled under it — a word set's own
   * «Повторити» (Г). Due cards outside it are neither resolved nor unresolved.
   */
  onlyDeckId?: number;
  /**
   * The cards come from the phone's copy, which carries no word or list: one without a
   * local word is still counted as unresolved (platform plan 91, 1.8-185).
   */
  countNameless?: boolean;
}

const isMyWords = (row: LinkedWordRow) =>
  row.deckListId?.startsWith(MY_WORDS_DECK_PREFIX) ?? false;

/**
 * The deck a word is drilled under: its card's list, else a course deck before
 * «My words», lowest id first.
 */
export function pickDeck(rows: LinkedWordRow[], listId?: string | null): LinkedWordRow {
  if (listId) {
    const own = rows.find((row) => row.deckListId === listId);
    if (own) return own;
  }
  return [...rows].sort(
    (a, b) => Number(isMyWords(a)) - Number(isMyWords(b)) || a.deckId - b.deckId,
  )[0];
}

/**
 * Matches due cards against local rows. Only VOCABULARY_WORD cards are
 * considered. A card without content (a server-side lookup that failed, or a
 * card from the offline copy, which never carries any) is drillable when its
 * word is in a local deck. Without one, a server card is left out — there is
 * neither a word nor a list to offer — while a card of the copy is a word of a
 * list the phone lacks, and is counted (`countNameless`).
 */
export function resolveDueWords(
  cards: SrsCard[],
  linkedWords: LinkedWordRow[],
  options: ResolveOptions = {},
): ResolvedDueWords {
  const byItemId = new Map<string, LinkedWordRow[]>();
  for (const row of linkedWords) {
    if (options.onlyDeckId !== undefined && row.deckId !== options.onlyDeckId) continue;
    const rows = byItemId.get(row.platformItemId);
    if (rows) rows.push(row);
    else byItemId.set(row.platformItemId, [row]);
  }

  const resolved: CourseDueWord[] = [];
  const unresolvedCardIds: string[] = [];
  const unresolvedListIds = new Set<string>();
  const unresolvedCountByList: Record<string, number> = {};
  const seenWordIds = new Set<number>();

  for (const card of cards) {
    if (card.contentType !== 'VOCABULARY_WORD') continue;
    const word = card.front?.word ?? '';

    const rows = byItemId.get(card.contentId);
    if (!rows) {
      // A set's own session counts only its words; a card elsewhere is not «missing».
      if (options.onlyDeckId !== undefined || (!word && !options.countNameless)) continue;
      unresolvedCardIds.push(card.id);
      if (card.front?.listId) {
        unresolvedListIds.add(card.front.listId);
        unresolvedCountByList[card.front.listId] =
          (unresolvedCountByList[card.front.listId] ?? 0) + 1;
      }
      continue;
    }
    const row = pickDeck(rows, card.front?.listId);
    // Two cards pointing at one local word would drill it twice and post two
    // reviews for the same word.
    if (seenWordIds.has(row.wordId)) continue;
    seenWordIds.add(row.wordId);

    resolved.push({
      cardId: card.id,
      wordId: row.wordId,
      deckId: row.deckId,
      languageCode: row.deckLanguage,
      state: card.state,
      word,
    });
  }

  return {
    resolved,
    unresolvedCardIds,
    unresolvedListIds: [...unresolvedListIds],
    unresolvedCountByList,
  };
}

/**
 * The words of one session: the first due word's language, in queue order, up
 * to `size`. What is left waits for the next round.
 */
export function pickSessionWords(
  resolved: CourseDueWord[],
  size = REVIEW_SESSION_SIZE,
): CourseDueWord[] {
  const first = resolved[0];
  if (!first) return [];
  return resolved.filter((word) => word.languageCode === first.languageCode).slice(0, size);
}

/** The decks of a session's words, in first-seen order — where padding comes from. */
export function decksOf(due: CourseDueWord[]): number[] {
  return [...new Set(due.map((word) => word.deckId))];
}

/**
 * How many extra words are needed for the 4-option modes to build a question
 * at all. Zero once the due set is big enough.
 */
export function padNeeded(dueCount: number, minPoolSize = MIN_POOL_SIZE): number {
  return Math.max(0, minPoolSize - dueCount);
}

/**
 * Assembles the session. `padCandidates` are words of the set's decks that are
 * *not* due; only as many as needed are taken, and any that collide with a due
 * word are dropped so a word is never both graded and filler.
 */
export function buildReviewSet(
  due: CourseDueWord[],
  padCandidates: WordDeck[],
  minPoolSize = MIN_POOL_SIZE,
): CourseReviewSet {
  const dueIds = new Set(due.map((word) => word.wordId));
  const needed = padNeeded(due.length, minPoolSize);
  const pads: WordDeck[] = [];

  for (const candidate of padCandidates) {
    if (pads.length >= needed) break;
    if (dueIds.has(candidate.wordId)) continue;
    if (pads.some((pad) => pad.wordId === candidate.wordId)) continue;
    pads.push(candidate);
  }

  return {
    due,
    padWordIds: pads.map((pad) => pad.wordId),
    wordIds: [...due.map((word) => word.wordId), ...pads.map((pad) => pad.wordId)],
    wordDecks: [
      ...due.map(({ wordId, deckId }) => ({ wordId, deckId })),
      ...pads,
    ],
    languageCode: due[0]?.languageCode ?? '',
  };
}

/**
 * Ordered modes of a course review session.
 *
 * `preview` is the flashcard screen in its non-scoring `review` mode: a card
 * the user has never seen cannot be *tested*. It shows the NEW words and awards
 * nothing.
 *
 * `context` and `matching` are absent by design: matching inflates "correct"
 * as its pool narrows, and the context query needs `word_examples` rows with
 * `isContextSentence = 1`, which the importer never writes.
 */
export type CourseReviewPhase = 'preview' | 'listening' | 'quiz' | 'spelling';

/** Due words the user has never studied — previewed, never graded. */
export function newCardWordIds(set: CourseReviewSet): number[] {
  return set.due.filter((word) => word.state === 'NEW').map((word) => word.wordId);
}

/**
 * Which modes this set can actually run.
 *
 * The 4-option modes are dropped when even the padded set cannot reach the
 * minimum. Spelling has no such floor, so a tiny set still gets a real,
 * gradeable session.
 */
export function planPhases(
  set: CourseReviewSet,
  previewWordIds: number[],
  minPoolSize = MIN_POOL_SIZE,
): CourseReviewPhase[] {
  if (set.wordIds.length === 0) return [];

  const phases: CourseReviewPhase[] = [];
  if (previewWordIds.length > 0) phases.push('preview');
  if (set.wordIds.length >= minPoolSize) phases.push('listening', 'quiz');
  phases.push('spelling');
  return phases;
}

/**
 * Whether an answer for this word counts toward a rating. Padding words are
 * drilled for the user's benefit but must leave the server schedule alone.
 */
export function isGraded(set: CourseReviewSet, wordId: number): boolean {
  return set.due.some((word) => word.wordId === wordId);
}

/** The card a graded word belongs to, for posting the review at session end. */
export function cardIdForWord(set: CourseReviewSet, wordId: number): string | null {
  return set.due.find((word) => word.wordId === wordId)?.cardId ?? null;
}

/** A stable key of the set's words and decks — what a session re-plans on. */
export function setKey(set: CourseReviewSet): string {
  return set.wordDecks.map(({ wordId, deckId }) => `${wordId}:${deckId}`).join(',');
}
