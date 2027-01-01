import { DatabaseSync } from 'node:sqlite';
import { cardStateRepository } from './CardStateRepository';

const mockDb = new DatabaseSync(':memory:');
jest.mock('../db/database', () => ({
  getDatabase: () => ({
    execute: async (sql: string, params: unknown[] = []) => ({
      rows: mockDb.prepare(sql).all(...(params as never[])),
    }),
  }),
}));
jest.mock('../store/authStore', () => ({
  authStore: { getState: () => ({ user: { id: 'me' } }) },
}));

beforeAll(() => {
  mockDb.exec(`
    CREATE TABLE words (id INTEGER PRIMARY KEY, platformItemId TEXT);
    CREATE TABLE word_progress (wordId INTEGER, deckId INTEGER, fsrsState TEXT);
    CREATE TABLE srs_card_replica (userId TEXT, contentId TEXT, contentType TEXT, state TEXT);
    INSERT INTO words VALUES (1, NULL), (2, 'item-2'), (3, 'item-3'), (4, NULL);
    INSERT INTO word_progress VALUES (1, 10, 'REVIEW'), (2, 10, 'REVIEW'), (4, 10, 'LEARNING');
    INSERT INTO srs_card_replica VALUES
      ('me', 'item-3', 'VOCABULARY_WORD', 'RELEARNING'),
      ('other', 'item-2', 'VOCABULARY_WORD', 'REVIEW');
  `);
});

const familiar = (id: number) => cardStateRepository.isFamiliar(id, 10);

describe('cardStateRepository.isFamiliar', () => {
  it('reads a local word from word_progress', async () => {
    expect(await familiar(1)).toBe(true);
    expect(await familiar(4)).toBe(false);
  });

  it('reads a platform word from this learner’s copy of the server’s card', async () => {
    expect(await familiar(3)).toBe(true);
    // A local row and another account's card say nothing about it.
    expect(await familiar(2)).toBe(false);
  });

  it('takes a word with no card for a new one', async () => {
    expect(await familiar(99)).toBe(false);
  });
});
