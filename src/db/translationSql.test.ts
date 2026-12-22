import { DatabaseSync } from 'node:sqlite';
import { exampleTranslationJoin, translationJoin } from './translationSql';

/**
 * Runs the joins on a real SQLite (node's own): the rule lives in SQL, so a
 * mocked database would only check the string (platform plan 91, 1.8-173).
 */
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT NOT NULL);
    CREATE TABLE translations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, wordId INTEGER NOT NULL,
      languageCode TEXT NOT NULL, translation TEXT NOT NULL, UNIQUE (wordId, languageCode));
    CREATE TABLE word_examples (id INTEGER PRIMARY KEY, wordId INTEGER NOT NULL, sentence TEXT NOT NULL);
    CREATE TABLE word_example_translations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, exampleId INTEGER NOT NULL,
      languageCode TEXT NOT NULL, translation TEXT NOT NULL);
  `);
  return db;
}

function translations(db: DatabaseSync, lang: string) {
  return db
    .prepare(
      `SELECT w.id AS wordId, t.translation FROM words w ${translationJoin()} ORDER BY w.id;`,
    )
    .all(lang);
}

describe('translationJoin', () => {
  it('takes the learner\'s language when the word has it', () => {
    const db = database();
    db.exec(`INSERT INTO words VALUES (1, 'hus');
      INSERT INTO translations (wordId, languageCode, translation) VALUES
        (1, 'ru', 'дом'), (1, 'uk', 'будинок');`);
    expect(translations(db, 'uk')).toEqual([{ wordId: 1, translation: 'будинок' }]);
    expect(translations(db, 'ru')).toEqual([{ wordId: 1, translation: 'дом' }]);
  });

  it('falls back to the oldest stored translation, so a course word in ru reaches an uk learner', () => {
    const db = database();
    db.exec(`INSERT INTO words VALUES (1, 'hus'), (2, 'bil');
      INSERT INTO translations (wordId, languageCode, translation) VALUES
        (1, 'ru', 'дом'), (2, 'en', 'car'), (2, 'ru', 'машина');`);
    expect(translations(db, 'uk')).toEqual([
      { wordId: 1, translation: 'дом' },
      { wordId: 2, translation: 'car' },
    ]);
  });

  it('keeps a word with no translation at all out, as the inner join it replaces did', () => {
    const db = database();
    db.exec(`INSERT INTO words VALUES (1, 'hus'), (2, 'bil');
      INSERT INTO translations (wordId, languageCode, translation) VALUES (1, 'uk', 'будинок');`);
    expect(translations(db, 'uk')).toEqual([{ wordId: 1, translation: 'будинок' }]);
  });

  it('yields one row per word however many languages it holds', () => {
    const db = database();
    db.exec(`INSERT INTO words VALUES (1, 'hus');
      INSERT INTO translations (wordId, languageCode, translation) VALUES
        (1, 'en', 'house'), (1, 'ru', 'дом'), (1, 'nb', 'hus');`);
    expect(translations(db, 'uk')).toHaveLength(1);
  });
});

describe('exampleTranslationJoin', () => {
  it('keeps an example without a translation and falls back like a word', () => {
    const db = database();
    db.exec(`INSERT INTO word_examples VALUES (1, 1, 'Et hus.'), (2, 1, 'Et nytt hus.');
      INSERT INTO word_example_translations (exampleId, languageCode, translation) VALUES
        (1, 'ru', 'Дом.');`);
    const rows = db
      .prepare(
        `SELECT e.id, et.translation FROM word_examples e ${exampleTranslationJoin()} ORDER BY e.id;`,
      )
      .all('uk');
    expect(rows).toEqual([
      { id: 1, translation: 'Дом.' },
      { id: 2, translation: null },
    ]);
  });
});
