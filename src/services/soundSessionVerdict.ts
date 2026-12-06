import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import type { SoundSession, TakeResult } from '../api/soundSession';

/* ─────────────────────────────────────────────────────────────────────────
 * The verdict of the last take, kept on the phone until the learner presses «Next» (platform
 * plan 91, 1.8-103). The engine moves a session on as soon as a take is heard, so a learner who
 * left on the verdict came back to the next step and never saw how that take went. It is shown
 * again only when the session has not moved since — same attempt, same take index.
 * ────────────────────────────────────────────────────────────────────── */

const storage = createAsyncStorage('voxord_sound_session');
const KEY = 'verdict';

/** A kept verdict for this session when nothing was said since, else null. Pure. */
export function verdictFor(
  kept: unknown,
  session: Pick<SoundSession, 'attemptId' | 'takeIndex'>,
): TakeResult | null {
  if (typeof kept !== 'object' || kept === null) return null;
  const take = kept as Partial<TakeResult>;
  if (typeof take.session !== 'object' || take.session === null) return null;
  return take.session.attemptId === session.attemptId && take.session.takeIndex === session.takeIndex
    ? (take as TakeResult)
    : null;
}

export async function keepVerdict(take: TakeResult): Promise<void> {
  try {
    await storage.setItem(KEY, JSON.stringify(take));
  } catch {
    // No room: coming back opens on the next step, as before.
  }
}

export async function dropVerdict(): Promise<void> {
  try {
    await storage.removeItem(KEY);
  } catch {
    // Nothing to drop.
  }
}

/** The kept verdict of this session, or null — a stale one is dropped on the way. */
export async function keptVerdict(session: Pick<SoundSession, 'attemptId' | 'takeIndex'>): Promise<TakeResult | null> {
  let raw: string | null = null;
  try {
    raw = await storage.getItem(KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const take = verdictFor(parsed, session);
  if (take === null) await dropVerdict();
  return take;
}
