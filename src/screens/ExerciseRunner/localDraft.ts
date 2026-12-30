import { useEffect } from 'react';
import { readCacheSnapshot, writeCacheSnapshot } from '../../lib/swrCache';
import { useDraftAutosave } from './useDraftAutosave';

/**
 * Unfinished work kept on the phone (platform plan 903) — for the templates whose work lives on
 * no attempt while it is being done. A gap-fill is checked many times, and the engine takes a
 * draft only for an attempt that has not been checked; so the words go to the signed-in
 * learner's own storage, which is emptied on sign-out (`lib/swrCache`).
 */
export interface LocalDraft {
  /** ISO time it was kept — a hand-in or check made later, on any device, outdates it. */
  savedAt: string;
  work: unknown;
}

const keyOf = (exerciseId: string) => `exercise-draft:${exerciseId}`;

/** Short: nothing goes over the network. */
const QUIET_MS = 400;

export async function readLocalDraft(exerciseId: string): Promise<LocalDraft | null> {
  try {
    const raw = await readCacheSnapshot<LocalDraft>(keyOf(exerciseId));
    if (typeof raw !== 'object' || raw === null || typeof raw.savedAt !== 'string') return null;
    return { savedAt: raw.savedAt, work: raw.work };
  } catch {
    return null;
  }
}

export function writeLocalDraft(exerciseId: string, work: unknown): Promise<void> {
  return writeCacheSnapshot(keyOf(exerciseId), { savedAt: new Date().toISOString(), work });
}

export function clearLocalDraft(exerciseId: string): Promise<void> {
  return writeCacheSnapshot(keyOf(exerciseId), null);
}

/** Whether the draft was kept after `iso` — always, when there is nothing to compare with. */
export function draftIsNewer(draft: LocalDraft, iso: unknown): boolean {
  if (typeof iso !== 'string') return true;
  const other = Date.parse(iso);
  return Number.isNaN(other) || Date.parse(draft.savedAt) > other;
}

/**
 * Keeps `work` as it changes and drops it once the item is closed. `null` — nothing done yet,
 * and nothing is written; a body that had work and lost it passes the empty work instead.
 */
export function useLocalDraft(
  exerciseId: string,
  work: unknown,
  { open, closed }: { open: boolean; closed: boolean },
): void {
  useDraftAutosave(work, (draft) => writeLocalDraft(exerciseId, draft), {
    enabled: open && !closed,
    quietMs: QUIET_MS,
  });
  useEffect(() => {
    if (closed) void clearLocalDraft(exerciseId);
  }, [closed, exerciseId]);
}
