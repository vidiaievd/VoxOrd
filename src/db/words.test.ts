import { DatabaseSync } from 'node:sqlite';
import { countWaitingWords, getNextWord } from './words';

const mockDb = new DatabaseSync(':memory:');
jest.mock('./database', () => ({
  getDatabase: () => ({
    execute: async (sql: string, params: unknown[] = []) => ({
      rows: mockDb.prepare(sql).all(...(params as never[])),
    }),
  }),
}));
jest.mock('./translationSql', () => ({
  translationJoin: () => 'JOIN translations t ON t.wordId = w.id AND t.languageCode = ?',
}));
jest.mock('../lib/translationLanguage', () => ({ currentTranslationLanguage: () => 'ru' }));

beforeAll(() => {
  mockDb.exec(`
    CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT, languageCode TEXT, audioMediaId TEXT, platformItemId TEXT,
      partOfSpeech TEXT, gender TEXT, ordbokenUrl TEXT, imageUrl TEXT);
    CREATE TABLE deck_words (deckId INTEGER, wordId INTEGER);
    CREATE TABLE translations (wordId INTEGER, languageCode TEXT, translation TEXT);
    CREATE TABLE word_forms (wordId INTEGER, formType TEXT, form TEXT);
    CREATE TABLE word_progress (wordId INTEGER, deckId INTEGER, status TEXT, reviewCount INTEGER,
      fsrsState TEXT, fsrsStability REAL, fsrsDifficulty REAL, fsrsDueAt INTEGER, fsrsReps INTEGER,
      fsrsLapses INTEGER, fsrsElapsedDays REAL, fsrsScheduledDays REAL, fsrsLearningSteps INTEGER,
      fsrsLastReviewedAt INTEGER, fsrsProfileId TEXT);
    CREATE TABLE session_results (wordId INTEGER, answeredAt INTEGER);
  `);
  for (const id of [1, 2, 3]) {
    mockDb.exec(`
      INSERT INTO words (id, word, languageCode) VALUES (${id}, 'ord ${id}', 'no');
      INSERT INTO deck_words VALUES (10, ${id});
      INSERT INTO translations VALUES (${id}, 'ru', 'слово');
      INSERT INTO word_progress (wordId, deckId, status) VALUES (${id}, 10, 'new');
    `);
  }
  mockDb.exec('INSERT INTO session_results VALUES (1, 2000), (2, 1000);');
});

describe('getNextWord', () => {
  it('leads with the word never shown, then the one shown longest ago', async () => {
    const order: number[] = [];
    for (let i = 0; i < 3; i++) order.push((await getNextWord(10, order))!.id);
    expect(order).toEqual([3, 2, 1]);
  });
});

describe('countWaitingWords', () => {
  it('counts what getNextWord has to give, and not a word due later', async () => {
    expect(await countWaitingWords(10)).toBe(3);
    mockDb.exec(`UPDATE word_progress SET fsrsProfileId = 'p', fsrsState = 'REVIEW', fsrsDueAt = ${Date.now() + 86_400_000} WHERE wordId = 3;`);
    expect(await countWaitingWords(10)).toBe(2);
    expect((await getNextWord(10, [1, 2])) === null).toBe(true);
  });
});
