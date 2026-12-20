import { DatabaseSync } from 'node:sqlite';

/**
 * A platform set's figures by the server's schedule, from the phone's copy of the learner's
 * cards (platform plan 91, 1.8-162, Г) — on a real SQLite. Before, a course set counted its
 * local `word_progress`, which nothing writes for course words: «N нових» forever, nothing due.
 */
let mockDb: DatabaseSync;
jest.mock('../db/database', () => ({
  getDatabase: () => ({
    execute: async (sql: string, params: unknown[] = []) => ({
      rows: mockDb.prepare(sql).all(...(params as never[])),
    }),
  }),
}));

import { deckRepository } from './DeckRepository';

const NOW = Date.now();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

beforeEach(() => {
  mockDb = new DatabaseSync(':memory:');
  mockDb.exec(`
    CREATE TABLE decks (id INTEGER PRIMARY KEY, title TEXT, icon TEXT, level TEXT, groupId INTEGER,
      languageCode TEXT, sortOrder INTEGER DEFAULT 0, createdAt INTEGER DEFAULT 0, platformListId TEXT);
    CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT, platformItemId TEXT);
    CREATE TABLE deck_words (deckId INTEGER, wordId INTEGER, PRIMARY KEY (deckId, wordId));
    CREATE TABLE word_progress (id INTEGER PRIMARY KEY AUTOINCREMENT, wordId INTEGER, deckId INTEGER,
      status TEXT DEFAULT 'new', reviewCount INTEGER DEFAULT 0, fsrsState TEXT, fsrsStability REAL,
      fsrsDifficulty REAL, fsrsDueAt INTEGER, fsrsProfileId TEXT);
    CREATE TABLE deck_user_settings (deckId INTEGER PRIMARY KEY, isFavorite INTEGER DEFAULT 0,
      status TEXT DEFAULT 'new', startedAt INTEGER, completedAt INTEGER);
    CREATE TABLE srs_card_replica (cardId TEXT PRIMARY KEY, userId TEXT, contentType TEXT,
      contentId TEXT, state TEXT, stability REAL, dueAt INTEGER);
  `);
  mockDb.exec(`
    INSERT INTO decks (id, title, icon, languageCode, platformListId) VALUES
      (1, '1A — Stillingsannonsen', 'book', 'nb', 'list-1A'),
      (2, 'Mine ord', 'book', 'nb', NULL);
    INSERT INTO words VALUES
      (1, 'smidig', 'i1'), (2, 'grunnleggende', 'i2'), (3, 'netthandelsløsning', 'i3'),
      (4, 'stilling', 'i4'), (5, 'søknad', 'i5'), (6, 'hus', NULL);
    INSERT INTO deck_words VALUES (1, 1), (1, 2), (1, 3), (1, 4), (1, 5), (2, 6);
    -- the local progress a course set never gets written: all five «new»
    INSERT INTO word_progress (wordId, deckId) VALUES (1, 1), (2, 1), (3, 1), (4, 1), (5, 1);
    INSERT INTO word_progress (wordId, deckId, fsrsState, fsrsStability, fsrsDueAt, fsrsProfileId)
      VALUES (6, 2, 'REVIEW', 1, ${NOW - HOUR}, 'p');
  `);
  const card = mockDb.prepare(
    'INSERT INTO srs_card_replica VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  // i1 due (review), i2 learned (a week out), i3 just introduced (NEW, due), i4 NEW tomorrow,
  // i5 no card. Another learner's card on i5 must not count.
  card.run('c1', 'pia', 'VOCABULARY_WORD', 'i1', 'REVIEW', 5, NOW - HOUR);
  card.run('c2', 'pia', 'VOCABULARY_WORD', 'i2', 'REVIEW', 12, NOW + 7 * DAY);
  card.run('c3', 'pia', 'VOCABULARY_WORD', 'i3', 'NEW', 0, NOW - 60_000);
  card.run('c4', 'pia', 'VOCABULARY_WORD', 'i4', 'NEW', 0, NOW + DAY);
  card.run('c9', 'bartek', 'VOCABULARY_WORD', 'i5', 'REVIEW', 5, NOW - HOUR);
});

describe('deckRepository.getAll — platform sets by the server schedule', () => {
  it('counts a course set from the copy: waiting (NEW included), new, learned', async () => {
    const [course] = (await deckRepository.getAll('pia')).filter(d => d.id === 1);
    expect(course).toMatchObject({
      schedule: 'server',
      totalWords: 5,
      repeatWords: 2,
      newWords: 2,
      learnedWords: 1,
      nextDueAt: null,
    });
  });

  it('names the next due card when nothing waits', async () => {
    mockDb.exec(`DELETE FROM srs_card_replica WHERE cardId IN ('c1', 'c3');`);
    const course = (await deckRepository.getAll('pia')).find(d => d.id === 1)!;
    expect(course.repeatWords).toBe(0);
    expect(course.nextDueAt).toBe(NOW + DAY);
  });

  it('keeps a set of the learner\'s own words on its local schedule', async () => {
    const own = (await deckRepository.getAll('pia')).find(d => d.id === 2)!;
    expect(own).toMatchObject({ schedule: 'local', totalWords: 1, repeatWords: 1 });
  });

  it('marks the «My words» set by its list id, and only it (1.8-180)', async () => {
    mockDb.exec(`INSERT INTO decks (id, title, icon, languageCode, platformListId)
      VALUES (3, 'Мої слова', 'book', 'nb', 'personal:nb');`);
    const decks = await deckRepository.getAll('pia');
    expect(decks.filter(d => d.isMyWords).map(d => d.id)).toEqual([3]);
  });

  it('without a learner, a platform set counts as never studied', async () => {
    const course = (await deckRepository.getAll(null)).find(d => d.id === 1)!;
    expect(course).toMatchObject({ repeatWords: 0, newWords: 5, learnedWords: 0 });
  });
});
