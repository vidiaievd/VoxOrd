import { open } from '@op-engineering/op-sqlite';
import type { DB } from './types';

/**
 * The phone's SQLite database of the signed-in learner (platform plan 91, 1.8-167 / OQ-167 (а′)).
 *
 * Each account has a file of its own: decks, word progress, sessions, stats — nothing in it
 * says whose it is, so the file is what keeps one learner's from another's. `account/accountData`
 * opens the account's file when a session starts and deletes it when the learner signs out;
 * between the two `getDatabase()` answers that file. With no account open it throws — every
 * learner screen sits behind the sign-in, so a call then is a stray one from a screen being
 * left, and must not land in anybody's file.
 */

/** The one file every build before 1.8-167 kept, for whoever happened to be signed in. */
export const LEGACY_DATABASE_NAME = 'ssz-VoxOrd.db';

/** Thrown by `getDatabase()` while no account's file is open. */
export class NoAccountDatabaseError extends Error {
  constructor() {
    super('No account database is open');
    this.name = 'NoAccountDatabaseError';
  }
}

let active: { name: string; db: DB } | null = null;

export function getDatabase(): DB {
  if (!active) throw new NoAccountDatabaseError();
  return active.db;
}

/** The file now open, or null. */
export function openDatabaseName(): string | null {
  return active?.name ?? null;
}

/** Opens `name` as the database `getDatabase()` answers, closing another one that was open. */
export function openDatabase(name: string): DB {
  if (active?.name === name) return active.db;
  closeDatabase();
  const db = open({ name });
  active = { name, db };
  return db;
}

export function closeDatabase(): void {
  if (!active) return;
  const { db } = active;
  active = null;
  try {
    db.close();
  } catch (e) {
    console.warn('[DB] Failed to close the database:', e);
  }
}

/** Deletes the file `name`, open or not. */
export function deleteDatabase(name: string): void {
  if (active?.name === name) {
    const { db } = active;
    active = null;
    db.delete();
    return;
  }
  open({ name }).delete();
}
