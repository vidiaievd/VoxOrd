import { createAsyncStorage } from '@react-native-async-storage/async-storage';

/**
 * Passive stale-while-revalidate cache for read-only course data (course
 * list, course home) — Phase 6. Two tiers:
 *  - in-memory: instant, but empty again after an app restart.
 *  - AsyncStorage snapshot: survives restarts, read once per key per process
 *    (see `useSwrResource`), so a cold-started screen can render the last
 *    known state before the network round-trip completes.
 *
 * Deliberately NOT a general offline cache: nothing here is a queue, there's
 * no invalidation beyond "a fresher fetch overwrites it", and callers are
 * expected to key entries so a stale value is never wrong-but-plausible
 * (e.g. include courseId, and a version/updatedAt where the payload can
 * change shape over time).
 *
 * The snapshots are the signed-in learner's — course homes with their progress, the courses
 * the downloader keeps for offline — so they live in the account's own storage, which
 * `account/accountData` names on sign-in and empties on sign-out (platform plan 91, 1.8-167).
 * With no account named nothing is read or written; memory is emptied whenever the account
 * changes.
 */
type Storage = ReturnType<typeof createAsyncStorage>;

let storage: Storage | null = null;

const memoryCache = new Map<string, unknown>();

/** Snapshots go to the storage `name` from now on; null — to none. Memory starts empty. */
export function setCacheStorage(name: string | null): void {
  storage = name === null ? null : createAsyncStorage(name);
  memoryCache.clear();
}

export function getMemoryCache<T>(key: string): T | undefined {
  return memoryCache.get(key) as T | undefined;
}

export function setMemoryCache<T>(key: string, data: T): void {
  memoryCache.set(key, data);
}

export async function readCacheSnapshot<T>(key: string): Promise<T | null> {
  const from = storage;
  if (from === null) return null;
  try {
    const raw = await from.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch (e) {
    console.warn(`[SwrCache] Failed to read snapshot for "${key}":`, e);
    return null;
  }
}

export async function writeCacheSnapshot<T>(key: string, data: T): Promise<void> {
  const to = storage;
  if (to === null) return;
  try {
    await to.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn(`[SwrCache] Failed to write snapshot for "${key}":`, e);
  }
}

/**
 * The first cached value (memory, then snapshot) under any of `keys`, in order — for a
 * resource kept under another key than the one asked for (`CourseResource.fallbackKeys`).
 */
export async function readCachedAny<T>(keys: readonly string[]): Promise<T | null> {
  for (const key of keys) {
    const value = getMemoryCache<T>(key) ?? (await readCacheSnapshot<T>(key));
    if (value !== null && value !== undefined) return value;
  }
  return null;
}
