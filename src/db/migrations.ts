import { DB } from './types';
import { FsrsAdapter } from '../srs/fsrs-adapter';
import { convertLegacyProgress, difficultyAnchors } from '../srs/legacyConversion';

export interface Migration {
  version: number;
  up: (db: DB) => Promise<void>;
}

export const migrations: Migration[] = [
  {
    version: 1,
    up: async db => {
      // Deck groups (categories)
      await db.execute(`
        CREATE TABLE IF NOT EXISTS deck_groups (
          id        INTEGER PRIMARY KEY AUTOINCREMENT,
          title     TEXT    NOT NULL,
          icon      TEXT    NOT NULL,
          sortOrder INTEGER NOT NULL DEFAULT 0,
          createdAt INTEGER NOT NULL
        );
      `);

      // Words
      await db.execute(`
        CREATE TABLE IF NOT EXISTS words (
          id           INTEGER PRIMARY KEY AUTOINCREMENT,
          word         TEXT    NOT NULL,
          languageCode TEXT    NOT NULL DEFAULT 'no',
          partOfSpeech TEXT    NOT NULL DEFAULT 'noun',
          gender       TEXT,
          level        TEXT,
          ordbokenUrl  TEXT,
          imageUrl     TEXT,
          createdAt    INTEGER NOT NULL
        );
      `);

      // Word forms (plural, verb forms, etc.)
      await db.execute(`
        CREATE TABLE IF NOT EXISTS word_forms (
          id       INTEGER PRIMARY KEY AUTOINCREMENT,
          wordId   INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
          formType TEXT    NOT NULL,
          form     TEXT    NOT NULL,
          UNIQUE (wordId, formType)
        );
      `);

      // Translations
      await db.execute(`
        CREATE TABLE IF NOT EXISTS translations (
          id           INTEGER PRIMARY KEY AUTOINCREMENT,
          wordId       INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
          languageCode TEXT    NOT NULL,
          translation  TEXT    NOT NULL,
          UNIQUE (wordId, languageCode)
        );
      `);

      // Decks
      await db.execute(`
        CREATE TABLE IF NOT EXISTS decks (
          id           INTEGER PRIMARY KEY AUTOINCREMENT,
          groupId      INTEGER REFERENCES deck_groups(id) ON DELETE SET NULL,
          title        TEXT    NOT NULL,
          icon         TEXT    NOT NULL,
          languageCode TEXT    NOT NULL DEFAULT 'no',
          level        TEXT,
          sortOrder    INTEGER NOT NULL DEFAULT 0,
          createdAt    INTEGER NOT NULL
        );
      `);

      // Many-to-many: word ↔ deck
      await db.execute(`
        CREATE TABLE IF NOT EXISTS deck_words (
          deckId  INTEGER NOT NULL REFERENCES decks(id)  ON DELETE CASCADE,
          wordId  INTEGER NOT NULL REFERENCES words(id)  ON DELETE CASCADE,
          PRIMARY KEY (deckId, wordId)
        );
      `);

      // Progress per word per deck
      await db.execute(`
        CREATE TABLE IF NOT EXISTS word_progress (
          id      INTEGER PRIMARY KEY AUTOINCREMENT,
          wordId  INTEGER NOT NULL REFERENCES words(id)  ON DELETE CASCADE,
          deckId  INTEGER NOT NULL REFERENCES decks(id)  ON DELETE CASCADE,
          status  TEXT    NOT NULL DEFAULT 'new',
          UNIQUE (wordId, deckId)
        );
      `);

      // User settings per deck
      await db.execute(`
        CREATE TABLE IF NOT EXISTS deck_user_settings (
          deckId      INTEGER PRIMARY KEY REFERENCES decks(id) ON DELETE CASCADE,
          isFavorite  INTEGER NOT NULL DEFAULT 0,
          status      TEXT    NOT NULL DEFAULT 'new',
          startedAt   INTEGER,
          completedAt INTEGER
        );
      `);
    },
  },
  {
    version: 2,
    up: async db => {
      // User profile
      await db.execute(`
        CREATE TABLE IF NOT EXISTS user_profile (
          id        INTEGER PRIMARY KEY DEFAULT 1,
          name      TEXT    NOT NULL DEFAULT 'User',
          avatar    TEXT    NOT NULL DEFAULT '👤',
          createdAt INTEGER NOT NULL
        );
      `);

      // Daily statistics (for chart)
      await db.execute(`
        CREATE TABLE IF NOT EXISTS user_stats (
          id              INTEGER PRIMARY KEY DEFAULT 1,
          xp              INTEGER NOT NULL DEFAULT 0,
          streak          INTEGER NOT NULL DEFAULT 0,
          longestStreak   INTEGER NOT NULL DEFAULT 0,
          lastActivityAt  INTEGER,
          totalWordsLearned INTEGER NOT NULL DEFAULT 0,
          totalSessions   INTEGER NOT NULL DEFAULT 0
        );
      `);

      // Daily activity (for chart)
      await db.execute(`
        CREATE TABLE IF NOT EXISTS daily_activity (
          id        INTEGER PRIMARY KEY AUTOINCREMENT,
          date      TEXT    NOT NULL UNIQUE,  -- 'YYYY-MM-DD'
          wordsStudied INTEGER NOT NULL DEFAULT 0,
          xpEarned  INTEGER NOT NULL DEFAULT 0,
          sessionsCount INTEGER NOT NULL DEFAULT 0
        );
      `);

      // Daily goal
      await db.execute(`
        CREATE TABLE IF NOT EXISTS daily_goal (
          id        INTEGER PRIMARY KEY DEFAULT 1,
          goal      INTEGER NOT NULL DEFAULT 20,
          updatedAt INTEGER NOT NULL
        );
      `);
    },
  },
  {
    version: 3,
    up: async db => {
      await db.execute(`
      ALTER TABLE word_progress
      ADD COLUMN memoryStage       INTEGER NOT NULL DEFAULT 0;
    `);
      await db.execute(`
      ALTER TABLE word_progress
      ADD COLUMN nextReview        INTEGER;
    `);
      await db.execute(`
      ALTER TABLE word_progress
      ADD COLUMN lastReviewed      INTEGER;
    `);
      await db.execute(`
      ALTER TABLE word_progress
      ADD COLUMN reviewCount       INTEGER NOT NULL DEFAULT 0;
    `);
      await db.execute(`
      ALTER TABLE word_progress
      ADD COLUMN successCount      INTEGER NOT NULL DEFAULT 0;
    `);
      await db.execute(`
      ALTER TABLE word_progress
      ADD COLUMN shortTermStrength REAL NOT NULL DEFAULT 0.0;
    `);
      await db.execute(`
      ALTER TABLE word_progress
      ADD COLUMN longTermStrength  REAL NOT NULL DEFAULT 0.0;
    `);
    },
  },
  {
    version: 4,
    up: async db => {
      await db.execute(`
      CREATE TABLE IF NOT EXISTS learning_sessions (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        deckId         INTEGER REFERENCES decks(id) ON DELETE SET NULL,
        sessionType    TEXT    NOT NULL,
        startedAt      INTEGER NOT NULL,
        finishedAt     INTEGER,
        totalWords     INTEGER NOT NULL DEFAULT 0,
        correctAnswers INTEGER NOT NULL DEFAULT 0,
        xpEarned       INTEGER NOT NULL DEFAULT 0
      );
    `);

      await db.execute(`
      CREATE TABLE IF NOT EXISTS session_results (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        sessionId      INTEGER NOT NULL REFERENCES learning_sessions(id) ON DELETE CASCADE,
        wordId         INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
        exerciseType   TEXT    NOT NULL,
        isCorrect      INTEGER NOT NULL DEFAULT 0,
        responseTimeMs INTEGER,
        answeredAt     INTEGER NOT NULL
      );
    `);
    },
  },
  {
    version: 5,
    up: async db => {
      await db.execute(`
      CREATE TABLE IF NOT EXISTS word_examples (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        wordId              INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
        sentence            TEXT    NOT NULL,
        sentenceLanguage    TEXT    NOT NULL DEFAULT 'no',
        createdAt           INTEGER NOT NULL
      );
    `);
      await db.execute(`
      CREATE TABLE IF NOT EXISTS word_example_translations (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        exampleId       INTEGER NOT NULL REFERENCES word_examples(id) ON DELETE CASCADE,
        languageCode    TEXT    NOT NULL,
        translation     TEXT    NOT NULL,
        UNIQUE (exampleId, languageCode)
      );
    `);
      await db.execute(`
      CREATE TABLE IF NOT EXISTS word_relations (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        wordId        INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
        relatedWordId INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
        relationType  TEXT    NOT NULL,
        strength      REAL    NOT NULL DEFAULT 1.0,
        UNIQUE (wordId, relatedWordId, relationType)
      );
    `);
    },
  },
  {
    version: 6,
    up: async db => {
      // Add context_sentence column to word_examples
      // for sentences specifically designed for gap-fill exercises
      await db.execute(`
      ALTER TABLE word_examples
      ADD COLUMN isContextSentence INTEGER NOT NULL DEFAULT 0;
    `);
    },
  },
  {
    version: 7,
    up: async db => {
      await db.execute(`
      CREATE TABLE IF NOT EXISTS word_mode_strength (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        wordId       INTEGER NOT NULL REFERENCES words(id),
        deckId       INTEGER NOT NULL REFERENCES decks(id),
        exerciseType TEXT    NOT NULL,
        strength     REAL    NOT NULL DEFAULT 0.0,
        errorCount   INTEGER NOT NULL DEFAULT 0,
        reviewCount  INTEGER NOT NULL DEFAULT 0,
        lastReviewed INTEGER,
        UNIQUE(wordId, deckId, exerciseType)
      );
    `);
      await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_wms_word_deck
        ON word_mode_strength(wordId, deckId);
    `);
      await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_wms_strength
        ON word_mode_strength(deckId, exerciseType, strength);
    `);
    },
  },
  {
    version: 8,
    up: async db => {
      // Linkage columns for importing a platform vocabulary list into a local
      // deck (course-integration plan, Phase 5.2). They are the only thing
      // connecting course content to the offline word database: a row with a
      // NULL platform id is a personal row the importer never touches.
      //
      // The migration runner has no transaction around `up()`, and SQLite
      // rejects a duplicate ADD COLUMN, so each step checks first — a partially
      // applied v8 can be re-run safely.
      await addColumnIfMissing(db, 'decks', 'platformListId', 'TEXT');
      await addColumnIfMissing(db, 'words', 'platformItemId', 'TEXT');
      await addColumnIfMissing(db, 'deck_groups', 'systemKey', 'TEXT');

      // Partial unique indexes: one deck per platform list, one word row per
      // platform vocabulary item, one group per system key — while leaving the
      // many existing NULL rows unconstrained.
      await db.execute(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_decks_platform_list
        ON decks(platformListId) WHERE platformListId IS NOT NULL;
    `);
      await db.execute(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_words_platform_item
        ON words(platformItemId) WHERE platformItemId IS NOT NULL;
    `);
      await db.execute(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_deck_groups_system_key
        ON deck_groups(systemKey) WHERE systemKey IS NOT NULL;
    `);
    },
  },
  {
    version: 9,
    up: async db => {
      // Repair migration — intentionally repeats v8's DDL verbatim.
      //
      // Devices that launched an intermediate build during Step 5.2 recorded
      // v8 in schema_migrations while its body was still empty, so none of the
      // three linkage columns exist there. A recorded version never re-runs,
      // which left those installs permanently broken ("no such column:
      // systemKey" on the first vocabulary import). Repeating the DDL under a
      // new version is the only way to reach them.
      //
      // Every statement is idempotent, so this is a no-op on installs where v8
      // applied correctly.
      await addColumnIfMissing(db, 'decks', 'platformListId', 'TEXT');
      await addColumnIfMissing(db, 'words', 'platformItemId', 'TEXT');
      await addColumnIfMissing(db, 'deck_groups', 'systemKey', 'TEXT');

      await db.execute(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_decks_platform_list
        ON decks(platformListId) WHERE platformListId IS NOT NULL;
    `);
      await db.execute(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_words_platform_item
        ON words(platformItemId) WHERE platformItemId IS NOT NULL;
    `);
      await db.execute(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_deck_groups_system_key
        ON deck_groups(systemKey) WHERE systemKey IS NOT NULL;
    `);
    },
  },
  {
    version: 10,
    up: async db => {
      // FSRS card columns on word_progress, replacing the 6-stage model
      // (course-integration plan, Step 9.3). The old columns — memoryStage,
      // nextReview, shortTermStrength, longTermStrength — are deliberately
      // KEPT and left untouched: the conversion below is lossy and
      // one-directional, so rollback has to mean "stop reading the new
      // columns", not "convert back". A later migration drops them once the
      // FSRS path is proven.
      //
      // Prefixed names because word_progress already has `status` and
      // `lastReviewed` meaning something else.
      await addColumnIfMissing(db, 'word_progress', 'fsrsState', 'TEXT');
      await addColumnIfMissing(db, 'word_progress', 'fsrsStability', 'REAL');
      await addColumnIfMissing(db, 'word_progress', 'fsrsDifficulty', 'REAL');
      await addColumnIfMissing(db, 'word_progress', 'fsrsDueAt', 'INTEGER');
      await addColumnIfMissing(db, 'word_progress', 'fsrsReps', 'INTEGER');
      await addColumnIfMissing(db, 'word_progress', 'fsrsLapses', 'INTEGER');
      await addColumnIfMissing(db, 'word_progress', 'fsrsElapsedDays', 'REAL');
      await addColumnIfMissing(db, 'word_progress', 'fsrsScheduledDays', 'REAL');
      await addColumnIfMissing(db, 'word_progress', 'fsrsLearningSteps', 'INTEGER');
      await addColumnIfMissing(db, 'word_progress', 'fsrsLastReviewedAt', 'INTEGER');
      await addColumnIfMissing(db, 'word_progress', 'fsrsProfileId', 'TEXT');

      // Due queries become "dueAt <= now" per deck instead of the old
      // status/stage scan.
      await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_word_progress_fsrs_due
        ON word_progress(deckId, fsrsDueAt);
    `);

      await backfillFsrsCards(db);
    },
  },
  {
    version: 11,
    up: async db => {
      // The phone's copy of the learner's vocabulary cards (offline plan, B1): what lets
      // course words be reviewed without the server. The server stays the owner of the
      // schedule — a refresh replaces these rows, a review offline only previews them.
      // Keyed by the SRS card id and scoped by user: a phone can change hands, and one
      // learner's schedule must never be drilled as another's.
      await db.execute(`
      CREATE TABLE IF NOT EXISTS srs_card_replica (
        cardId TEXT PRIMARY KEY,
        userId TEXT NOT NULL,
        contentId TEXT NOT NULL,
        state TEXT NOT NULL,
        stability REAL NOT NULL,
        difficulty REAL NOT NULL,
        dueAt INTEGER NOT NULL,
        elapsedDays REAL NOT NULL,
        scheduledDays REAL NOT NULL,
        learningSteps INTEGER NOT NULL,
        reps INTEGER NOT NULL,
        lapses INTEGER NOT NULL,
        lastReviewedAt INTEGER,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
    `);
      await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_srs_card_replica_due
        ON srs_card_replica(userId, dueAt);
    `);
      // The day's vocabulary budget as the last refresh saw it, counted on by reviews
      // given offline. One row per learner.
      await db.execute(`
      CREATE TABLE IF NOT EXISTS srs_replica_meta (
        userId TEXT PRIMARY KEY,
        dailyLimit INTEGER NOT NULL,
        reviewedToday INTEGER NOT NULL,
        day TEXT NOT NULL,
        syncedAt INTEGER NOT NULL
      );
    `);
    },
  },
  {
    version: 12,
    up: async db => {
      await removeDemoData(db);
    },
  },
  {
    version: 13,
    up: async db => {
      // The copy carries every card the learner is shown, not only words (platform plan 91,
      // 1.8-75): the count without a connection is the server's, and exercises come back
      // to review. Rows already kept are words.
      await db.execute(`
      ALTER TABLE srs_card_replica ADD COLUMN contentType TEXT NOT NULL DEFAULT 'VOCABULARY_WORD';
    `);
    },
  },
  {
    version: 14,
    up: async db => {
      // The word's own recording, which the importer used to drop (platform plan 106, К1).
      // Lists already on the phone get it on their next import (`services/wordSoundBackfill`).
      await addColumnIfMissing(db, 'words', 'audioMediaId', 'TEXT');
    },
  },
];

/**
 * The demo decks the first build seeded — «Базовый норвежский», «Технологии», «Еда и быт» and
 * their words — removed (offline plan, B1.5). Since the home screen moved to courses nothing
 * shows them, and their words could only ever be drilled from screens no longer reachable.
 *
 * Told apart by what they lack, not by their titles: every deck the app makes now carries a
 * `platformListId` (a course vocabulary list, or `personal:<language>` for «My words»), every
 * word made since carries a `platformItemId`. A word goes only if no other deck holds it.
 * The user's profile, stats, daily goal and activity are not demo data and stay; a learning
 * session over a demo deck stays in the history with its deck unset.
 *
 * `PRAGMA foreign_keys` is off in this app, so nothing cascades: every table that points at
 * a word or a deck is cleared by hand, children first, in one batch.
 */
async function removeDemoData(db: DB): Promise<void> {
  const demoDecks = 'SELECT id FROM decks WHERE platformListId IS NULL';
  const demoWords = `SELECT id FROM words
    WHERE platformItemId IS NULL
      AND id NOT IN (
        SELECT wordId FROM deck_words WHERE deckId NOT IN (${demoDecks})
      )`;

  // Fixed before anything is deleted: removing `deck_words` would change who counts as demo.
  await db.execute(`CREATE TEMP TABLE IF NOT EXISTS v12_demo_decks AS ${demoDecks};`);
  await db.execute(`CREATE TEMP TABLE IF NOT EXISTS v12_demo_words AS ${demoWords};`);

  const decks = 'SELECT id FROM v12_demo_decks';
  const words = 'SELECT id FROM v12_demo_words';
  await db.executeBatch([
    [
      `DELETE FROM word_example_translations WHERE exampleId IN
         (SELECT id FROM word_examples WHERE wordId IN (${words}));`,
    ],
    [`DELETE FROM word_examples WHERE wordId IN (${words});`],
    [`DELETE FROM word_relations WHERE wordId IN (${words}) OR relatedWordId IN (${words});`],
    [`DELETE FROM word_forms WHERE wordId IN (${words});`],
    [`DELETE FROM translations WHERE wordId IN (${words});`],
    [`DELETE FROM session_results WHERE wordId IN (${words});`],
    [`DELETE FROM word_mode_strength WHERE wordId IN (${words}) OR deckId IN (${decks});`],
    [`DELETE FROM word_progress WHERE wordId IN (${words}) OR deckId IN (${decks});`],
    [`DELETE FROM deck_words WHERE deckId IN (${decks}) OR wordId IN (${words});`],
    [`DELETE FROM deck_user_settings WHERE deckId IN (${decks});`],
    [`UPDATE learning_sessions SET deckId = NULL WHERE deckId IN (${decks});`],
    [`DELETE FROM decks WHERE id IN (${decks});`],
    [`DELETE FROM words WHERE id IN (${words});`],
    // The demo groups; a group the importer made has a `systemKey`.
    [
      `DELETE FROM deck_groups WHERE systemKey IS NULL
         AND id NOT IN (SELECT groupId FROM decks WHERE groupId IS NOT NULL);`,
    ],
  ]);

  await db.execute('DROP TABLE IF EXISTS v12_demo_decks;');
  await db.execute('DROP TABLE IF EXISTS v12_demo_words;');
}

/**
 * One-time conversion of existing 6-stage progress into FSRS cards.
 *
 * Idempotent and re-runnable: it only touches rows with no fsrsProfileId yet,
 * which matters because the migration runner records a version only after
 * `up()` succeeds — a failure part-way through means the whole migration runs
 * again on the next launch.
 *
 * Course words are skipped entirely. Their schedule belongs to the server
 * (plan Phase 8), and the local 6-stage engine was already suppressed for them
 * in Step 8.1b-3, so there is no local history worth converting.
 *
 * NOTE for the read/write path (Step 9.4): this backfill is not the only way a
 * row can exist. `seedIfEmpty()` runs *after* migrations, and the vocabulary
 * importer inserts rows at any time, so a word_progress row with a NULL
 * fsrsProfileId is normal and means "not an FSRS card yet". Callers must treat
 * that as a fresh card to introduce, never as a card with stability 0.
 */
async function backfillFsrsCards(db: DB): Promise<void> {
  const engine = new FsrsAdapter();
  const now = Date.now();
  const anchors = difficultyAnchors(engine, now);

  const result = await db.execute(`
    SELECT wp.id, wp.memoryStage, wp.nextReview, wp.lastReviewed,
           wp.reviewCount, wp.successCount
    FROM word_progress wp
    JOIN words w ON w.id = wp.wordId
    WHERE wp.fsrsProfileId IS NULL
      AND w.platformItemId IS NULL;
  `);

  const rows = result.rows ?? [];
  if (rows.length === 0) {
    console.log('[DB] v10: no legacy word_progress rows to convert');
    return;
  }

  const updates = rows.map(row => {
    const card = convertLegacyProgress(
      {
        memoryStage: (row.memoryStage ?? 0) as number,
        nextReview: (row.nextReview ?? null) as number | null,
        lastReviewed: (row.lastReviewed ?? null) as number | null,
        reviewCount: (row.reviewCount ?? 0) as number,
        successCount: (row.successCount ?? 0) as number,
      },
      anchors,
      engine.profileId,
      now,
    );

    return [
      `UPDATE word_progress
          SET fsrsState = ?, fsrsStability = ?, fsrsDifficulty = ?, fsrsDueAt = ?,
              fsrsReps = ?, fsrsLapses = ?, fsrsElapsedDays = ?, fsrsScheduledDays = ?,
              fsrsLearningSteps = ?, fsrsLastReviewedAt = ?, fsrsProfileId = ?
        WHERE id = ?;`,
      [
        card.state, card.stability, card.difficulty, card.dueAt,
        card.reps, card.lapses, card.elapsedDays, card.scheduledDays,
        card.learningSteps, card.lastReviewedAt, card.profileId,
        row.id as number,
      ],
    ] as [string, (string | number | null)[]];
  });

  // Chunked so a large personal library is a handful of native calls rather
  // than one call per word.
  const CHUNK = 200;
  for (let i = 0; i < updates.length; i += CHUNK) {
    await db.executeBatch(updates.slice(i, i + CHUNK));
  }

  console.log(`[DB] v10: converted ${updates.length} word_progress rows to FSRS cards`);
}

async function addColumnIfMissing(
  db: DB,
  table: string,
  column: string,
  definition: string,
): Promise<void> {
  const info = await db.execute(`PRAGMA table_info(${table});`);
  const exists = (info.rows ?? []).some(row => row.name === column);
  if (exists) return;
  await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
}
