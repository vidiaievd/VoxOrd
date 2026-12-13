import { createAsyncStorage } from '@react-native-async-storage/async-storage';

/* ─────────────────────────────────────────────────────────────────────────
 * A note on the phone that a session was left open (platform plan 91, 1.8-110; the web's
 * `open-session-mark`, 1.8-38). The engine resumes an open session on «start», but the screen
 * cannot tell before asking — it offered «Begin session» to a learner halfway through one. The
 * mark only picks the words; the engine still decides what opens.
 * ────────────────────────────────────────────────────────────────────── */

const storage = createAsyncStorage('voxord_sound_session');
const KEY = 'open';

interface Mark {
  attemptId: string;
  expiresAt: string | null;
}

/** A mark of a session not past the engine's expiry; a mark without one is not trusted. Pure. */
export function markIsOpen(mark: unknown, now: number = Date.now()): boolean {
  if (typeof mark !== 'object' || mark === null) return false;
  const m = mark as Partial<Mark>;
  if (typeof m.attemptId !== 'string') return false;
  const until = typeof m.expiresAt === 'string' ? Date.parse(m.expiresAt) : NaN;
  return Number.isFinite(until) ? until > now : false;
}

export async function markSessionOpen(attemptId: string, expiresAt: string | null): Promise<void> {
  try {
    await storage.setItem(KEY, JSON.stringify({ attemptId, expiresAt } satisfies Mark));
  } catch {
    // No room: the screen says «Begin», as before.
  }
}

export async function clearSessionOpen(): Promise<void> {
  try {
    await storage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Whether a session is marked open and not expired; never throws. */
export async function hasOpenSession(now: number = Date.now()): Promise<boolean> {
  try {
    const raw = await storage.getItem(KEY);
    return raw === null ? false : markIsOpen(JSON.parse(raw), now);
  } catch {
    return false;
  }
}
