import { DatabaseSync } from 'node:sqlite';

/**
 * The word modes on a real SQLite (node's own), the review session's scope across decks
 * (platform plan 91, 1.8-162, А) and the translation rule (1.8-173). The rules live in SQL,
 * so a mocked database would only check strings.
 */
let mockDb: DatabaseSync;
jest.mock('../db/database', () => ({
  getDatabase: () => ({
    execute: async (sql: string, params: unknown[] = []) => {
      const statement = mockDb.prepare(sql);
      return /^\s*(SELECT|WITH)/i.test(sql)
        ? { rows: statement.all(...(params as never[])) }
        : (statement.run(...(params as never[])), { rows: [] });
    },
  }),
}));
jest.mock('../lib/translationLanguage', () => ({ currentTranslationLanguage: () => 'uk' }));

import { quizRepository } from './QuizRepository';
import { listeningRepository } from './ListeningRepository';
import { spellingRepository } from './SpellingRepository';
import { wordModeStrengthRepository } from './WordModeStrengthRepository';
import { courseReviewRepository } from './CourseReviewRepository';
import { deckOfWord, scopeKey, sessionDeckId, type DrillScope } from './drillScope';

beforeEach(() => {
  mockDb = new DatabaseSync(':memory:');
  mockDb.exec(`
    CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT NOT NULL, partOfSpeech TEXT NOT NULL DEFAULT 'noun',
      languageCode TEXT NOT NULL DEFAULT 'nb', audioMediaId TEXT);
    CREATE TABLE decks (id INTEGER PRIMARY KEY, platformListId TEXT, languageCode TEXT NOT NULL DEFAULT 'nb');
    CREATE TABLE deck_words (deckId INTEGER NOT NULL, wordId INTEGER NOT NULL, PRIMARY KEY (deckId, wordId));
    CREATE TABLE translations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, wordId INTEGER NOT NULL,
      languageCode TEXT NOT NULL, translation TEXT NOT NULL, UNIQUE (wordId, languageCode));
    CREATE TABLE word_mode_strength (
      id INTEGER PRIMARY KEY AUTOINCREMENT, wordId INTEGER NOT NULL, deckId INTEGER NOT NULL,
      exerciseType TEXT NOT NULL, strength REAL NOT NULL DEFAULT 0.0, errorCount INTEGER NOT NULL DEFAULT 0,
      reviewCount INTEGER NOT NULL DEFAULT 0, lastReviewed INTEGER, UNIQUE(wordId, deckId, exerciseType));
  `);
  // Deck 1 (unit 1A) holds words 1–3, deck 2 (unit 2B) words 4–6, deck 3 is «My words» with word 1 again.
  // Words of deck 1 are translated in ru only (the course's language), deck 2's in uk.
  mockDb.exec(`
    INSERT INTO decks VALUES (1, 'list-1A', 'nb'), (2, 'list-2B', 'nb'), (3, 'personal:nb', 'nb');
    INSERT INTO words (id, word) VALUES (1, 'smidig'), (2, 'hus'), (3, 'bil'), (4, 'tog'), (5, 'buss'), (6, 'fly');
    INSERT INTO deck_words VALUES (1, 1), (1, 2), (1, 3), (2, 4), (2, 5), (2, 6), (3, 1);
    INSERT INTO translations (wordId, languageCode, translation) VALUES
      (1, 'ru', 'гибкий'), (2, 'ru', 'дом'), (3, 'ru', 'машина'),
      (4, 'uk', 'потяг'), (5, 'uk', 'автобус'), (6, 'uk', 'літак');
  `);
});

const scope: DrillScope = {
  words: [
    { wordId: 1, deckId: 1 },
    { wordId: 4, deckId: 2 },
  ],
};

describe('the word modes over a scope of two decks', () => {
  it('quiz asks about the scope\'s words, falling back to the material\'s ru where uk is missing', async () => {
    const questions = await quizRepository.getQuestionsForDeck(scope, undefined, [1, 4]);
    expect(questions.map(q => [q.wordId, q.correctAnswer]).sort()).toEqual([
      [1, 'гибкий'],
      [4, 'потяг'],
    ]);
    // Distractors come from both decks — four options each.
    for (const q of questions) expect(q.options).toHaveLength(4);
  });

  it('listening and spelling take the same words', async () => {
    const listening = await listeningRepository.getQuestionsForDeck(scope, 'uk', [1, 4]);
    expect(listening.map(q => q.wordId).sort()).toEqual([1, 4]);
    const spelling = await spellingRepository.getQuestionsForDeck(scope, 'uk', [1, 4]);
    expect(spelling.map(q => [q.wordId, q.translation]).sort()).toEqual([
      [1, 'гибкий'],
      [4, 'потяг'],
    ]);
  });

  it('reads mode strength under each word\'s own deck', async () => {
    // Word 4 is weak in deck 2, strong elsewhere: in the scope it is drilled under deck 2.
    mockDb.exec(`INSERT INTO word_mode_strength (wordId, deckId, exerciseType, strength) VALUES
      (4, 2, 'spelling', -0.9), (1, 3, 'spelling', -1.0), (1, 1, 'spelling', 0.8);`);
    const spelling = await spellingRepository.getQuestionsForDeck(scope, 'uk', [1, 4]);
    expect(spelling.map(q => q.wordId)).toEqual([4, 1]);
  });

  it('a deck still drills only that deck', async () => {
    const questions = await quizRepository.getQuestionsForDeck(2, 'uk');
    expect(questions.map(q => q.wordId).sort()).toEqual([4, 5, 6]);
  });

  it('writes an answer\'s strength under the word\'s deck in the scope', async () => {
    await wordModeStrengthRepository.recordAnswer(4, deckOfWord(scope, 4), 'quiz', true);
    await wordModeStrengthRepository.recordAnswer(9, deckOfWord(scope, 9), 'quiz', true);
    const rows = mockDb.prepare('SELECT wordId, deckId FROM word_mode_strength').all();
    expect(rows).toEqual([{ wordId: 4, deckId: 2 }]);
  });
});

describe('courseReviewRepository', () => {
  it('pads from the set\'s decks with each word\'s deck, never the due words', async () => {
    const pads = await courseReviewRepository.getPaddingCandidates([2, 1], [1, 4], 10);
    expect(pads.map(p => p.wordId).sort()).toEqual([2, 3, 5, 6]);
    expect(Object.fromEntries(pads.map(p => [p.wordId, p.deckId]))).toEqual({
      2: 1,
      3: 1,
      5: 2,
      6: 2,
    });
  });
});

describe('drillScope helpers', () => {
  it('a deck is its own session deck; a scope across decks has none', () => {
    expect(sessionDeckId(7)).toBe(7);
    expect(sessionDeckId(scope)).toBeUndefined();
    expect(deckOfWord(7, 123)).toBe(7);
    expect(deckOfWord(scope, 4)).toBe(2);
    expect(scopeKey(scope)).toBe('words:1:1,4:2');
  });
});
