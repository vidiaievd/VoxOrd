import type { WordDeck } from '../lib/courseReviewSet';
import { TABLE } from '../db/types';

/**
 * What a word mode drills (platform plan 91, 1.8-162, А): a deck — the word
 * sets, deep session, single modes — or words from several decks, each with the
 * deck it is drilled under — the review session over every due word. The deck
 * of a word says where its mode strength is read and written and where its
 * distractors come from.
 */
export type DrillScope = number | { readonly words: readonly WordDeck[] };

const isDeck = (scope: DrillScope): scope is number => typeof scope === 'number';

/** Ids come from SQLite; anything else would end up inside SQL text. */
const int = (value: number): number => {
  if (!Number.isInteger(value)) throw new Error(`Not an id: ${value}`);
  return value;
};

/** A dependency key for hooks: the deck, or the words with their decks. */
export function scopeKey(scope: DrillScope): string {
  return isDeck(scope)
    ? `deck:${scope}`
    : `words:${scope.words.map(({ wordId, deckId }) => `${wordId}:${deckId}`).join(',')}`;
}

/** The deck a learning session row records — none for a session across decks. */
export function sessionDeckId(scope: DrillScope): number | undefined {
  return isDeck(scope) ? scope : undefined;
}

/** The deck a word's mode strength is kept under, or null when it is not in the scope. */
export function deckOfWord(scope: DrillScope, wordId: number): number | null {
  if (isDeck(scope)) return scope;
  return scope.words.find((word) => word.wordId === wordId)?.deckId ?? null;
}

/** The decks of the scope, in first-seen order. */
export function decksOfScope(scope: DrillScope): number[] {
  return isDeck(scope) ? [scope] : [...new Set(scope.words.map((word) => word.deckId))];
}

/**
 * The drilled words as a join aliased `dw` with `wordId` and `deckId` columns,
 * placed right after `FROM words w`. For a deck it is `deck_words`; for words it
 * is the scope itself, so a word is drilled under its own deck even when it is
 * linked to others.
 */
export function scopeWordsJoin(scope: DrillScope): { sql: string; params: number[] } {
  if (isDeck(scope)) {
    return {
      sql: `JOIN ${TABLE.DECK_WORDS} dw ON dw.wordId = w.id AND dw.deckId = ?`,
      params: [scope],
    };
  }
  const rows = scope.words.map(
    ({ wordId, deckId }) => `SELECT ${int(wordId)} AS wordId, ${int(deckId)} AS deckId`,
  );
  const source =
    rows.length > 0 ? rows.join(' UNION ALL ') : 'SELECT NULL AS wordId, NULL AS deckId WHERE 0';
  return { sql: `JOIN (${source}) dw ON dw.wordId = w.id`, params: [] };
}

/** Every word of the scope's decks as `dw` — where distractors are drawn from. */
export function scopeDecksJoin(scope: DrillScope): { sql: string; params: number[] } {
  if (isDeck(scope)) {
    return {
      sql: `JOIN ${TABLE.DECK_WORDS} dw ON dw.wordId = w.id AND dw.deckId = ?`,
      params: [scope],
    };
  }
  const decks = decksOfScope(scope).map(int);
  return {
    sql: `JOIN ${TABLE.DECK_WORDS} dw ON dw.wordId = w.id AND dw.deckId IN (${
      decks.length > 0 ? decks.join(',') : 'NULL'
    })`,
    params: [],
  };
}
