import { createAsyncStorage } from '@react-native-async-storage/async-storage';

/**
 * The UTC month (`YYYY-MM`) in which this phone was told the month's «Check»s are spent
 * (platform plan 91, phase 1a, point 7: an exhausted monthly limit is told once, at the refusal,
 * and not again until the next period; the web's `ssz:precheck:spent-month`).
 *
 * The learner's limit — the school's per learner, the own plan's credits — runs by UTC month,
 * so the month is the period. Every «Check» mounted later that month starts closed: no button
 * rather than a button refused on each exercise. Kept in memory for the synchronous read a
 * screen's first render needs, and on the phone across runs; a storage that refuses only costs
 * the engine one more refusal.
 */
const storage = createAsyncStorage('voxord_runner');
const KEY = 'precheck.spentMonth';

let spentMonth: string | null = null;
let loading: Promise<void> | null = null;

export const monthOf = (now: Date): string => now.toISOString().slice(0, 7);

/** Read what the phone keeps, once per run of the app. */
export function loadPrecheckMonth(): Promise<void> {
  if (loading === null) {
    loading = storage
      .getItem(KEY)
      .then(value => {
        // A mark made during the read is newer than the stored one.
        if (spentMonth === null && typeof value === 'string') spentMonth = value;
      })
      .catch(() => undefined);
  }
  return loading;
}

/** Whether this month's checks were already reported spent — as far as the phone knows now. */
export function isPrecheckMonthSpent(now: Date = new Date()): boolean {
  return spentMonth === monthOf(now);
}

/** The refusal was told: no «Check» until the next month. */
export function markPrecheckMonthSpent(now: Date = new Date()): void {
  spentMonth = monthOf(now);
  storage.setItem(KEY, spentMonth).catch(() => undefined);
}

/** Tests only: a fresh run of the app. */
export function resetPrecheckMonth(): void {
  spentMonth = null;
  loading = null;
}

// Started at import, so the mark is usually in memory by the first exercise.
void loadPrecheckMonth();
