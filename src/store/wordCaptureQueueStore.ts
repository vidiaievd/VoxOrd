import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import { ApiError } from '../api/client';
import {
  captureWord,
  type CaptureWordRequest,
  type CaptureWordResponse,
} from '../api/personalVocabulary';
import { isOwnedBy, randomNonce, shouldRetry } from '../lib/reviewQueue';
import { syncMyWords } from '../lib/myWordsSync';
import { vocabularyImportRepository } from '../repositories/VocabularyImportRepository';
import { vocabularyReplica } from '../services/vocabularyReplica';
import { authStore } from './authStore';

const storage = createAsyncStorage('voxord_word_capture_queue');
const STORAGE_KEY = 'queue';

interface QueuedCapture {
  id: string;
  request: CaptureWordRequest;
  queuedAt: string;
  /** Who captured it — goes out only in that learner's session (see `QueuedReview.userId`). */
  userId?: string;
}

/** A word added offline, as the screens show it until the server has it. */
export interface QueuedWord {
  id: string;
  surfaceForm: string;
  targetLanguage: string;
  translation: string | null;
  contextSentence: string | null;
  vocabularyItemId: string | null;
  queuedAt: string;
}

export type CaptureOutcome =
  | { kind: 'saved'; response: CaptureWordResponse }
  | { kind: 'queued' }
  | { kind: 'refused'; error: ApiError };

/**
 * Words the student added from a text, on their way to «My words» (plan 75). Each is
 * written here first and sent at once, so a word tapped without a connection is kept and
 * goes out with the next flush rather than being lost. The server treats a word captured
 * twice as the same word, which makes a replay harmless. Words of another learner wait for
 * theirs to sign back in.
 */
class WordCaptureQueueStore {
  private queue: QueuedCapture[] = [];
  private loaded = false;
  private flushing: Promise<Map<string, CaptureWordResponse>> | null = null;
  private listeners = new Set<() => void>();

  async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = await storage.getItem(STORAGE_KEY);
      if (raw) this.queue = JSON.parse(raw) as QueuedCapture[];
    } catch (e) {
      console.warn('[WordCaptureQueue] Failed to load:', e);
    }
    this.loaded = true;
    this.notify();
  }

  /** Words of the signed-in learner still waiting for the server. */
  get pendingCount(): number {
    return this.pendingCountFor(currentUserId());
  }

  /** Entries of this learner still waiting — also once their session is gone (OQ-52). */
  pendingCountFor(userId: string | null): number {
    return this.queue.filter(entry => isOwnedBy(entry.userId, userId)).length;
  }

  /**
   * Words of the signed-in learner still waiting for the server, oldest first — shown beside
   * the copy of «My words» offline (1.8-158).
   */
  async queuedWords(): Promise<QueuedWord[]> {
    await this.load();
    const userId = currentUserId();
    return this.queue
      .filter(entry => isOwnedBy(entry.userId, userId))
      .map(entry => ({
        id: entry.id,
        surfaceForm: entry.request.surfaceForm,
        targetLanguage: entry.request.targetLanguage,
        translation: entry.request.translation ?? null,
        contextSentence: entry.request.contextSentence ?? null,
        vocabularyItemId: entry.request.vocabularyItemId ?? null,
        queuedAt: entry.queuedAt,
      }));
  }

  async submit(request: CaptureWordRequest): Promise<CaptureOutcome> {
    await this.load();
    const userId = currentUserId();
    const entry: QueuedCapture = {
      id: randomNonce(),
      request,
      queuedAt: new Date().toISOString(),
      ...(userId ? { userId } : {}),
    };

    // Sent directly first, so a refusal (an empty form, a phrase) reaches the person who
    // can fix it instead of being dropped later in a background flush.
    try {
      const response = await captureWord(request);
      // Words queued earlier go out behind this one; their order does not matter.
      this.flush().catch(() => undefined);
      return { kind: 'saved', response };
    } catch (e) {
      const error = e instanceof ApiError ? e : null;
      if (error && !shouldRetry(error.status))
        return { kind: 'refused', error };
    }

    this.queue = [...this.queue, entry];
    await this.persist();
    // A course word goes into review on the phone at once (1.8-158).
    if (request.vocabularyItemId) await introduceOnPhone(request.vocabularyItemId);
    return { kind: 'queued' };
  }

  /** Sends everything queued. Single-flight; stops at the first word that must wait. */
  flush(): Promise<Map<string, CaptureWordResponse>> {
    if (this.flushing) return this.flushing;
    this.flushing = this.doFlush().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async doFlush(): Promise<Map<string, CaptureWordResponse>> {
    await this.load();
    const delivered = new Map<string, CaptureWordResponse>();
    const settled: string[] = [];
    const userId = currentUserId();

    for (const entry of [...this.queue]) {
      if (!isOwnedBy(entry.userId, userId)) continue;
      try {
        delivered.set(entry.id, await captureWord(entry.request));
        settled.push(entry.id);
      } catch (e) {
        const status = e instanceof ApiError ? e.status : null;
        if (shouldRetry(status)) break;
        console.warn(
          `[WordCaptureQueue] Dropping «${entry.request.surfaceForm}» — refused (${status}).`,
        );
        settled.push(entry.id);
      }
    }

    if (settled.length > 0) {
      const done = new Set(settled);
      const languages = new Set(
        this.queue.filter(q => delivered.has(q.id)).map(q => q.request.translationLanguage),
      );
      this.queue = this.queue.filter(q => !done.has(q.id));
      await this.persist();
      // A word that reached «My words» goes into review now, not the next time that screen is
      // opened (platform plan 91, 1.8-158: words added offline never became cards).
      for (const language of languages) {
        await syncMyWords(language).catch(e =>
          console.warn('[WordCaptureQueue] Putting delivered words into review failed:', e),
        );
      }
    }
    return delivered;
  }

  private async persist(): Promise<void> {
    try {
      await storage.setItem(STORAGE_KEY, JSON.stringify(this.queue));
    } catch (e) {
      console.warn('[WordCaptureQueue] Failed to persist:', e);
    }
    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach(l => l());
  }
}

/**
 * Review of a word added offline starts on the phone (1.8-158): a provisional card, drilled
 * against the word's row — so only for a word some deck on the phone holds. Never fails the add.
 */
async function introduceOnPhone(vocabularyItemId: string): Promise<void> {
  try {
    if (!(await vocabularyImportRepository.hasWordForItem(vocabularyItemId))) return;
    await vocabularyReplica.introduceLocally(vocabularyItemId);
  } catch (e) {
    console.warn('[WordCaptureQueue] Putting the word into review on the phone failed:', e);
  }
}

function currentUserId(): string | null {
  return authStore.getState().user?.id ?? null;
}

export const wordCaptureQueueStore = new WordCaptureQueueStore();
