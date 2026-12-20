import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import {
  closeDatabase,
  deleteDatabase,
  LEGACY_DATABASE_NAME,
  openDatabase,
} from '../db/database';
import { runMigrations } from '../db/migrationRunner';
import { seedAppRows } from '../db/seed';
import type { DB } from '../db/types';
import { setCacheStorage } from '../lib/swrCache';
import { clearHttpCache } from '../lib/httpCache';

/* ─────────────────────────────────────────────────────────────────────────
 * The learner's data on this phone, one account at a time (platform plan 91, 1.8-167;
 * OQ-167, variant (а′) — owner, 20.12).
 *
 * Before this the phone kept one SQLite file and one course cache for whoever was signed in:
 * the next learner on the same phone saw the last one's decks (a school's private word lists)
 * and their progress. Now each account has its own SQLite file and its own cache storage,
 * opened when its session starts (`activate`, before the app shows the learner anything) and
 * deleted when the learner signs out (`erase`). Signing in as someone else erases whatever
 * another account left — a session the server ended keeps its files until then, so the same
 * learner signing back in loses nothing. The phone thus holds at most one learner's data, and
 * keeping several (switching accounts) would only mean not erasing.
 *
 * Not here, on purpose: the queues of work not sent yet (exercise outbox, reviews, captured
 * words, local attempts). Each entry already names its owner and goes out only in that
 * learner's session, so they wait on the phone for the owner's next sign-in. Course media
 * (`mediaCache`) stay as well — the owner's call: they are the courses' files, not the learner's.
 * ────────────────────────────────────────────────────────────────────── */

/** Where one account's data lives. */
export interface AccountFiles {
  db: string;
  cache: string;
}

interface Registry {
  accounts: Record<string, AccountFiles>;
  /** The files of the builds before 1.8-167 are taken by their learner or gone. */
  legacySettled: boolean;
}

/** The files every build before 1.8-167 kept, for whoever was signed in. */
export const LEGACY_FILES: AccountFiles = { db: LEGACY_DATABASE_NAME, cache: 'voxord_swr_cache' };

/**
 * Storages that hold one learner's things without naming them — emptied whenever an account's
 * data goes: the last course opened, the runner's quiet marks (the spent «Check»s of their plan,
 * the Plus line closed), the downloader's records of what it fetched (left behind, they would
 * tell the next walk that a course erased with the cache is still on the phone).
 */
export const ACCOUNT_STORAGES = ['voxord_last_course', 'voxord_runner', 'voxord_course_download'];

export function filesFor(userId: string): AccountFiles {
  return { db: `voxord-${userId}.db`, cache: `voxord_swr_cache_${userId}` };
}

/**
 * Why a session starts. `stored` — the session the phone kept (a cold start, a refresh): the
 * learner who was signed in when the app was updated, and so the owner of the legacy files.
 * `signIn` — a password or a code just given.
 */
export type ActivationReason = 'stored' | 'signIn';

export interface AccountDataDeps {
  readRegistry(): Promise<string | null>;
  writeRegistry(value: string): Promise<void>;
  openDatabase(name: string): DB;
  closeDatabase(): void;
  deleteDatabase(name: string): void;
  /** Brings a database to the current schema and puts in the rows the app needs. */
  prepare(db: DB): Promise<void>;
  setCacheStorage(name: string | null): void;
  clearStorage(name: string): Promise<void>;
  /** Empties the HTTP client's disk cache — answers to the last learner's requests (1.8-178). */
  clearHttpCache(): Promise<void>;
}

export class AccountData {
  private activeUser: string | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private resetListeners = new Set<() => void>();

  constructor(private readonly deps: AccountDataDeps) {}

  /** The account whose data is open now. */
  activeUserId(): string | null {
    return this.activeUser;
  }

  /**
   * `listener` drops what a module keeps in memory of the learner — called whenever the account
   * whose data is open changes, and when it is erased.
   */
  onReset(listener: () => void): () => void {
    this.resetListeners.add(listener);
    return () => this.resetListeners.delete(listener);
  }

  /** Opens `userId`'s data (made on first use), erasing any other account's. */
  activate(userId: string, reason: ActivationReason): Promise<void> {
    return this.serial(async () => {
      if (this.activeUser === userId) return;

      const registry = await this.readRegistry();
      let files: AccountFiles | undefined = registry.accounts[userId];
      if (!registry.legacySettled) {
        if (!files && reason === 'stored') {
          files = LEGACY_FILES;
        } else {
          // Kept for a learner who signed out before the update — not the one signing in now.
          await this.eraseFiles(LEGACY_FILES);
          await this.clearAccountStorages();
        }
        registry.legacySettled = true;
      }
      files ??= filesFor(userId);

      const others = Object.entries(registry.accounts).filter(([id]) => id !== userId);
      for (const [, otherFiles] of others) await this.eraseFiles(otherFiles);
      if (others.length > 0) await this.clearAccountStorages();

      // Named before the file is made, so no file is ever on the phone that the registry misses.
      registry.accounts = { [userId]: files };
      await this.writeRegistry(registry);

      const db = this.deps.openDatabase(files.db);
      await this.deps.prepare(db);
      this.deps.setCacheStorage(files.cache);
      this.activeUser = userId;
      this.notifyReset();
    });
  }

  /** Deletes `userId`'s data from the phone — the learner signed out. */
  erase(userId: string): Promise<void> {
    return this.serial(async () => {
      if (this.activeUser === userId) {
        this.activeUser = null;
        this.deps.setCacheStorage(null);
      }
      const registry = await this.readRegistry();
      const files = registry.accounts[userId];
      if (files) {
        await this.eraseFiles(files);
        delete registry.accounts[userId];
        await this.writeRegistry(registry);
      } else {
        // Nothing of theirs recorded; whatever is open is not to be left behind either.
        this.deps.closeDatabase();
      }
      await this.clearAccountStorages();
      this.notifyReset();
    });
  }

  private async eraseFiles(files: AccountFiles): Promise<void> {
    try {
      this.deps.deleteDatabase(files.db);
    } catch (e) {
      console.warn(`[AccountData] Failed to delete ${files.db}:`, e);
    }
    try {
      await this.deps.clearStorage(files.cache);
    } catch (e) {
      console.warn(`[AccountData] Failed to clear ${files.cache}:`, e);
    }
  }

  private async clearAccountStorages(): Promise<void> {
    // Every path that erases an account's data comes here, so the cached answers go with it.
    try {
      await this.deps.clearHttpCache();
    } catch (e) {
      console.warn('[AccountData] Failed to clear the HTTP cache:', e);
    }
    for (const name of ACCOUNT_STORAGES) {
      try {
        await this.deps.clearStorage(name);
      } catch (e) {
        console.warn(`[AccountData] Failed to clear ${name}:`, e);
      }
    }
  }

  private async readRegistry(): Promise<Registry> {
    try {
      const raw = await this.deps.readRegistry();
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Registry>;
        if (parsed && typeof parsed.accounts === 'object' && parsed.accounts !== null) {
          return { accounts: { ...parsed.accounts }, legacySettled: parsed.legacySettled === true };
        }
      }
    } catch (e) {
      console.warn('[AccountData] Unreadable registry, starting a new one:', e);
    }
    return { accounts: {}, legacySettled: false };
  }

  private async writeRegistry(registry: Registry): Promise<void> {
    await this.deps.writeRegistry(JSON.stringify(registry));
  }

  private notifyReset(): void {
    this.resetListeners.forEach(listener => {
      try {
        listener();
      } catch (e) {
        console.warn('[AccountData] A reset listener failed:', e);
      }
    });
  }

  /** One change at a time: a sign-out and the next sign-in must not interleave. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => undefined);
    return next;
  }
}

const registryStorage = createAsyncStorage('voxord_accounts');
const REGISTRY_KEY = 'registry';

export const accountData = new AccountData({
  readRegistry: () => registryStorage.getItem(REGISTRY_KEY),
  writeRegistry: value => registryStorage.setItem(REGISTRY_KEY, value),
  openDatabase,
  closeDatabase,
  deleteDatabase,
  prepare: async db => {
    await runMigrations(db);
    await seedAppRows(db);
  },
  setCacheStorage,
  clearStorage: name => createAsyncStorage(name).clear(),
  clearHttpCache,
});
