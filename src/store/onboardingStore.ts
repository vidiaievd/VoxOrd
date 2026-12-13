import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import type { StudentIntakeDraft } from '../lib/intake/rules';

/**
 * What the phone keeps about the onboarding questionnaire (plan 97, step 16), per account:
 * - `done:<userId>` — the server said onboarding is done, so a start (offline too) does not
 *   ask again; written only from the server's answer;
 * - `draft:<userId>` — the screens answered so far and where the learner was, so closing the
 *   app does not lose them until the one save at the end.
 */
const storage = createAsyncStorage('voxord_onboarding');

export interface StoredDraft {
  draft: StudentIntakeDraft;
  stepIndex: number;
}

/**
 * A draft kept before plan 91, П-22 / П-22б (one goal per language, interests without an order) is
 * dropped: the learner starts the screens again from what the server has.
 */
function isCurrentDraft(draft: unknown): draft is StudentIntakeDraft {
  const d = draft as Partial<StudentIntakeDraft> | null;
  return (
    !!d &&
    Array.isArray(d.interestOrder) &&
    Array.isArray(d.languages) &&
    d.languages.every((l) => Array.isArray((l as { goals?: unknown }).goals))
  );
}

export const onboardingStore = {
  async isDone(userId: string): Promise<boolean> {
    try {
      return (await storage.getItem(`done:${userId}`)) === '1';
    } catch {
      return false;
    }
  },

  async markDone(userId: string): Promise<void> {
    try {
      await storage.setItem(`done:${userId}`, '1');
      await storage.removeItem(`draft:${userId}`);
    } catch (e) {
      console.warn('[Onboarding] Failed to save:', e);
    }
  },

  async loadDraft(userId: string): Promise<StoredDraft | null> {
    try {
      const raw = await storage.getItem(`draft:${userId}`);
      const stored = raw ? (JSON.parse(raw) as StoredDraft) : null;
      return stored && isCurrentDraft(stored.draft) ? stored : null;
    } catch {
      return null;
    }
  },

  async saveDraft(userId: string, value: StoredDraft): Promise<void> {
    try {
      await storage.setItem(`draft:${userId}`, JSON.stringify(value));
    } catch {
      // A lost draft costs a few taps; nothing to tell the learner.
    }
  },
};
