import { isServerOutOfReach } from '../api/isNetworkError';
import { ApiError } from '../api/client';
import {
  getCardReplica,
  getVocabularyReplica,
  type ReviewRating,
  type SrsCard,
  type VocabularyReplica,
} from '../api/srs';
import {
  applyLocalReview,
  countReview,
  dueRows,
  fromReplicaCard,
  localDay,
  mergeServerCard,
  quotaToday,
  splitDue,
  toSrsCard,
  type ReplicaRow,
} from '../lib/srsReplica';
import { srsReplicaRepository } from '../repositories/SrsReplicaRepository';
import { FsrsAdapter } from '../srs/fsrs-adapter';
import type { SrsEngine } from '../srs/engine.port';
import { authStore } from '../store/authStore';
import { reviewQueueStore } from '../store/reviewQueueStore';

/** Cards a review session draws from the copy, as many as `/srs/due` gives online. */
const DUE_LIMIT = 100;

export interface ReplicaDueQueue {
  cards: SrsCard[];
  reviewedToday: number;
  dailyLimit: number;
}

/**
 * Whether a failed due-queue load should fall back to the copy: the server was not reached,
 * or answered as one that is down. A refusal (4xx) is the server speaking, and stands.
 */
export function shouldUseReplica(error: unknown): boolean {
  return isServerOutOfReach(error);
}

/**
 * The phone's copy of the learner's vocabulary cards, kept with the server (offline plan, B1).
 *
 * - `refresh()` replaces the copy with the server's, once the queued reviews have gone out —
 *   `sessionSync` runs it after the queues. Cards whose reviews are still queued keep their
 *   local numbers until those reviews land.
 * - `recordReview()` applies a rating to the copy as the server will, so a word reviewed
 *   offline is not due again a minute later.
 * - `dueQueue()` is the due queue drawn from the copy when the server cannot give one.
 *
 * Every call is for the signed-in learner and does nothing without one.
 */
class VocabularyReplicaService {
  /** The refresh under way — a second caller waits for it rather than fetching twice. */
  private inFlight: Promise<void> | null = null;

  constructor(private readonly engine: SrsEngine = new FsrsAdapter()) {}

  refresh(): Promise<void> {
    this.inFlight ??= this.fetchAndReplace().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /**
   * Takes the copy afresh when it is older than `maxAgeMs` — or was never taken.
   *
   * The sync takes it only when the session comes online; a learner who then reviews and does
   * exercises online leaves a copy of the morning behind, and the first time the network
   * drops, the phone counts what was already done (platform plan 91, 1.8-77). The due count
   * calls this each time the server's own count is read afresh.
   */
  async refreshIfOlderThan(maxAgeMs: number, now: number = Date.now()): Promise<void> {
    const userId = currentUserId();
    if (!userId) return;
    const quota = await srsReplicaRepository.getQuota(userId);
    if (quota && now - quota.syncedAt < maxAgeMs) return;
    await this.refresh();
  }

  private async fetchAndReplace(): Promise<void> {
    const userId = currentUserId();
    if (!userId) return;
    const replica = await fetchReplica();
    // The answer may have taken long enough for the session to change hands.
    if (currentUserId() !== userId) return;

    const keep = await reviewQueueStore.pendingCardIds();
    await srsReplicaRepository.replaceAll(userId, replica.cards.map(fromReplicaCard), keep);

    const now = Date.now();
    await srsReplicaRepository.putQuota(
      userId,
      {
        dailyLimit: replica.dailyLimit,
        // Reviews still queued are not in the server's count yet.
        reviewedToday: replica.reviewedToday + keep.size,
        day: localDay(now),
      },
      now,
    );
  }

  /** Returns when the copy now has the card due (ms), or null when the copy has no such card. */
  async recordReview(
    cardId: string,
    rating: ReviewRating,
    reviewedAt: Date,
  ): Promise<number | null> {
    const userId = currentUserId();
    if (!userId) return null;
    const at = reviewedAt.getTime();

    const row = await srsReplicaRepository.get(userId, cardId);
    let dueAt: number | null = null;
    if (row) {
      const reviewed = applyLocalReview(row, rating, at, this.engine);
      await srsReplicaRepository.put(userId, reviewed);
      dueAt = reviewed.dueAt;
    }
    const quota = await srsReplicaRepository.getQuota(userId);
    if (quota) {
      await srsReplicaRepository.putQuota(userId, countReview(quota, at), quota.syncedAt);
    }
    return dueAt;
  }

  /** The server's answer to a review: its numbers replace the preview. */
  async recordServerCard(card: SrsCard): Promise<void> {
    const userId = currentUserId();
    if (!userId || card.userId !== userId) return;
    const row = await srsReplicaRepository.get(userId, card.id);
    await srsReplicaRepository.put(userId, mergeServerCard(row, card));
  }

  /** Null when the copy was never taken — there is nothing to review from. */
  async dueQueue(now: number = Date.now()): Promise<ReplicaDueQueue | null> {
    const userId = currentUserId();
    if (!userId) return null;
    const quota = await srsReplicaRepository.getQuota(userId);
    if (!quota) return null;

    // The session drills words; exercises are opened one by one (`exerciseReview`).
    const words = (await srsReplicaRepository.getAll(userId)).filter(isWord);
    const rows = dueRows(words, now, DUE_LIMIT);
    return {
      cards: rows.map(row => toSrsCard(row, userId, this.engine, now)),
      ...quotaToday(quota, now),
    };
  }

  /**
   * How many cards are due at `now`, all of them and of every type — what the server's
   * `dueNowCount` says online, not the queue's first hundred. Null when the copy was never
   * taken.
   */
  async dueCount(now: number = Date.now()): Promise<number | null> {
    return (await this.dueSplit(now))?.total ?? null;
  }

  /** The due count split into words and exercise cards; null when the copy was never taken. */
  async dueSplit(
    now: number = Date.now(),
  ): Promise<{ total: number; words: number; exercises: number } | null> {
    const rows = await this.dueAll(now);
    if (!rows) return null;
    return { total: rows.length, ...splitDue(rows) };
  }

  /** Every due row of the copy, earliest first; null when the copy was never taken. */
  async dueAll(now: number = Date.now()): Promise<ReplicaRow[] | null> {
    const userId = currentUserId();
    if (!userId) return null;
    if (!(await srsReplicaRepository.getQuota(userId))) return null;
    return dueRows(await srsReplicaRepository.getAll(userId), now, Infinity);
  }
}

function isWord(row: ReplicaRow): boolean {
  return row.contentType === 'VOCABULARY_WORD';
}

/** Every card the learner is shown; a server without `cards/replica` gives words only. */
async function fetchReplica(): Promise<VocabularyReplica> {
  try {
    return await getCardReplica();
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return getVocabularyReplica();
    throw e;
  }
}

function currentUserId(): string | null {
  return authStore.getState().user?.id ?? null;
}

export const vocabularyReplica = new VocabularyReplicaService();
