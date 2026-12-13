import { createAsyncStorage } from '@react-native-async-storage/async-storage';

/**
 * Block 10's «Writing and speaking» notice, hidden for good once the learner closes it — per
 * account: another learner signing in on the same phone still sees it (platform plan 91, 1.4.8).
 * The pre-1.4.8 key, one for the whole phone, is no longer read.
 */
const storage = createAsyncStorage('voxord_today');
const keyOf = (userId: string) => `home.soloWritingNotice.dismissed:${userId}`;

export async function isSoloWritingDismissed(userId: string): Promise<boolean> {
  try {
    return (await storage.getItem(keyOf(userId))) === '1';
  } catch {
    // Unreadable: shown again, which is the safe side.
    return false;
  }
}

export async function dismissSoloWriting(userId: string): Promise<void> {
  try {
    await storage.setItem(keyOf(userId), '1');
  } catch {
    // Hidden for this session; it may come back next time.
  }
}
