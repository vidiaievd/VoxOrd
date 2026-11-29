import { createAsyncStorage } from '@react-native-async-storage/async-storage';

/**
 * How often a learner on the free plan reads the one quiet line about paid AI review (platform
 * plan 91, phase 1a, point 7 — the owner's rule: «if a free account is shown it all the time,
 * the app will not take off»). The web's `self-review/plus-hint.ts`, on the phone:
 *
 * - the line sits only on the result card of free-form work the learner rates themselves —
 *   never a modal, a banner, a push or the lesson;
 * - at most `perSession` cards per run of the app carry it (a card it was put on keeps it while
 *   it is on screen);
 * - once the learner closes it, it stays away for `quietDays`.
 *
 * The session is the app's process (kept in memory); the closing is kept on the phone. It is a
 * courtesy, not a right: losing it costs one more quiet line, and a storage that cannot be read
 * shows none — quiet is the safe side.
 */
export interface PlusHintSettings {
  perSession: number;
  quietDays: number;
}

/** The web's defaults (`NEXT_PUBLIC_PLUS_HINT_PER_SESSION` / `…_QUIET_DAYS`). */
export const PLUS_HINT_SETTINGS: PlusHintSettings = { perSession: 1, quietDays: 14 };

export const CLOSED_KEY = 'plusHint.closedAt';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The part of AsyncStorage this file uses — a test passes a plain object. */
export interface AsyncKeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const storage: AsyncKeyValue = createAsyncStorage('voxord_runner');

/** The attempts whose card carried the line in this run of the app. */
const shownThisSession: string[] = [];

/** Tests only: a fresh run of the app. */
export function resetPlusHintSession(): void {
  shownThisSession.length = 0;
}

/**
 * Whether the result card of `attemptId` carries the line. Call once per card; the caller keeps
 * the answer.
 */
export async function takePlusHint(
  attemptId: string,
  now: number,
  settings: PlusHintSettings = PLUS_HINT_SETTINGS,
  store: AsyncKeyValue = storage,
): Promise<boolean> {
  if (shownThisSession.includes(attemptId)) return true;
  if (shownThisSession.length >= settings.perSession) return false;
  let closedAt: number;
  try {
    closedAt = Number(await store.getItem(CLOSED_KEY));
  } catch {
    return false;
  }
  if (Number.isFinite(closedAt) && closedAt > 0 && now - closedAt < settings.quietDays * DAY_MS) return false;
  // Read again after the await: two cards asking at once must not both take the one place.
  if (shownThisSession.includes(attemptId)) return true;
  if (shownThisSession.length >= settings.perSession) return false;
  shownThisSession.push(attemptId);
  return true;
}

/** The learner closed the line: away for `quietDays`. */
export async function closePlusHint(now: number, store: AsyncKeyValue = storage): Promise<void> {
  try {
    await store.setItem(CLOSED_KEY, String(now));
  } catch {
    // Nothing to keep it in; the session cap still holds.
  }
}
