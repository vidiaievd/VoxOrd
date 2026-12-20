import { createAsyncStorage } from '@react-native-async-storage/async-storage';

/**
 * When this phone was told the «Check»s are spent (platform plan 91, phase 1a, point 7: an
 * exhausted limit is told once, at the refusal, and not again until the next period; the web's
 * `ssz:precheck:spent-month`).
 *
 * Two forms of the mark, as on the web (platform plan 96, step 5):
 * - `YYYY-MM` — the UTC month: the school's monthly limit per learner (`learner_limit`), or an
 *   own plan whose refusal named no period end;
 * - `{"until":"<ISO>"}` — the end of the own plan's period (`pool_empty` with `periodEnd`).
 * Marks made before plan 96 are the first form and stay good.
 *
 * Every «Check» mounted later in the period starts closed: no button rather than a button
 * refused on each exercise. Kept in memory for the synchronous read a screen's first render
 * needs, and on the phone across runs; a storage that refuses only costs the engine one more
 * refusal.
 */
const storage = createAsyncStorage('voxord_runner');
const KEY = 'precheck.spentMonth';

let mark: string | null = null;
let loading: Promise<void> | null = null;

export const monthOf = (now: Date): string => now.toISOString().slice(0, 7);

/** The instant a stored `{"until"}` mark ends; null for any other value. */
function untilOf(stored: string): number | null {
  if (!stored.startsWith('{')) return null;
  try {
    const until = (JSON.parse(stored) as { until?: unknown }).until;
    const at = typeof until === 'string' ? Date.parse(until) : Number.NaN;
    return Number.isNaN(at) ? null : at;
  } catch {
    return null;
  }
}

/** Read what the phone keeps, once per run of the app. */
export function loadPrecheckMonth(): Promise<void> {
  if (loading === null) {
    loading = storage
      .getItem(KEY)
      .then(value => {
        // A mark made during the read is newer than the stored one.
        if (mark === null && typeof value === 'string') mark = value;
      })
      .catch(() => undefined);
  }
  return loading;
}

/** Whether the running period's checks were already reported spent — as far as the phone knows now. */
export function isPrecheckSpent(now: Date = new Date()): boolean {
  if (mark === null) return false;
  const until = untilOf(mark);
  return until !== null ? now.getTime() < until : mark === monthOf(now);
}

/**
 * The refusal was told: no «Check» until `periodEnd` (the own plan's renewal), or — when no
 * end is known — until the next UTC month.
 */
export function markPrecheckSpent(periodEnd: string | null, now: Date = new Date()): void {
  const valid = periodEnd !== null && !Number.isNaN(Date.parse(periodEnd));
  mark = valid ? JSON.stringify({ until: periodEnd }) : monthOf(now);
  storage.setItem(KEY, mark).catch(() => undefined);
}

/**
 * Forgets the mark in memory, as a fresh run of the app would: in tests, and when the learner's
 * data leaves the phone or another learner's is opened (platform plan 91, 1.8-167) — the mark is
 * the learner's plan, not the phone's.
 */
export function resetPrecheckMonth(): void {
  mark = null;
  loading = null;
}

// Started at import, so the mark is usually in memory by the first exercise.
void loadPrecheckMonth();
