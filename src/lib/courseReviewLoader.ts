import { getDueCards, type SrsCard } from '../api/srs';
import { shouldUseReplica, vocabularyReplica } from '../services/vocabularyReplica';
import { courseReviewRepository } from '../repositories/CourseReviewRepository';
import {
  buildReviewSet,
  decksOf,
  padNeeded,
  pickSessionWords,
  resolveDueWords,
  type CourseReviewSet,
  type LinkedWordRow,
} from './courseReviewSet';

/**
 * Composes the server due queue and the local word database into the one
 * review session to run (platform plan 91, 1.8-162, А) — the place remote SRS
 * state and local decks meet.
 *
 * It lives here rather than in `src/api/` because it is not an endpoint
 * wrapper: `src/api/` stays purely remote, `src/repositories/` purely local,
 * and this reads from both. The decisions are the pure functions in
 * `courseReviewSet`; what remains is fetching, importing and ordering.
 */

export interface CourseReviewOverview {
  /** The session to run now, or null when nothing drillable is due. */
  set: CourseReviewSet | null;
  /** Due words that can actually be drilled, across all decks. */
  totalDue: number;
  /**
   * Due cards with no local word — their vocabulary list is not on the phone,
   * or the word was added upstream after the last import. Online the loader
   * imports those lists first when asked to (В); what remains here could not be
   * imported, or the phone's copy answered offline.
   */
  unresolvedCardIds: string[];
  /** The lists behind `unresolvedCardIds`, deduped. */
  unresolvedListIds: string[];
  /** Due cards per list in `unresolvedListIds`. */
  unresolvedCountByList: Record<string, number>;
  /**
   * Today's review count and the cap it is measured against, straight from the
   * due envelope, so the screen can say "that's the day's quota" *before* a
   * session.
   */
  reviewedToday: number;
  dailyLimit: number;
  /**
   * The server could not be reached and the session comes from the phone's
   * copy of the learner's cards (offline plan, B1): the ratings go out with the
   * connection.
   */
  fromReplica: boolean;
}

/** Imports one platform list onto the phone; throws when it cannot. */
export type ListImporter = (listId: string) => Promise<void>;

export interface LoadCourseReviewOptions {
  /** Translation language for card content — the learner's word-translation one. */
  language: string;
  /** Server caps this at 100. */
  limit?: number;
  /** Only the words of this deck, drilled under it — a word set's «Повторити» (Г). */
  onlyDeckId?: number;
  /**
   * Online, the lists due words sit in but the phone lacks are imported with this
   * before the session is built (В). Without it they stay unresolved.
   */
  importList?: ListImporter;
  /** Words in the session; `REVIEW_SESSION_SIZE` by default. */
  sessionSize?: number;
}

const DEFAULT_DUE_LIMIT = 100;

export async function loadCourseReviewSets(
  options: LoadCourseReviewOptions,
): Promise<CourseReviewOverview> {
  const linkedWords = courseReviewRepository.getLinkedWords();
  // Awaited on either path below; a failure here must not go unhandled while the other
  // path's error is the one being thrown.
  linkedWords.catch(() => undefined);
  let envelope: Awaited<ReturnType<typeof getDueCards>>;
  try {
    envelope = await getDueCards({
      limit: options.limit ?? DEFAULT_DUE_LIMIT,
      language: options.language,
      includeExamples: false,
    });
  } catch (e) {
    if (!shouldUseReplica(e)) throw e;
    // Without the server, the phone's copy of the cards gives the queue — or, never taken,
    // nothing, and the original failure stands.
    const replica = await vocabularyReplica.dueQueue();
    if (!replica) throw e;
    return composeReviewSets(replica.cards, await linkedWords, options, {
      reviewedToday: replica.reviewedToday,
      dailyLimit: replica.dailyLimit,
      fromReplica: true,
    });
  }

  const quota = {
    reviewedToday: envelope.reviewedToday,
    dailyLimit: envelope.dailyLimit,
    fromReplica: false,
  };
  let rows = await linkedWords;
  if (options.importList && options.onlyDeckId === undefined) {
    const missing = resolveDueWords(envelope.cards, rows).unresolvedListIds;
    if (missing.length > 0 && (await importLists(missing, options.importList)) > 0) {
      rows = await courseReviewRepository.getLinkedWords();
    }
  }
  return composeReviewSets(envelope.cards, rows, options, quota);
}

/**
 * Imports the lists one by one; a list that fails stays unresolved (its words are
 * then named on the screen) and never fails the session. Returns how many came in.
 */
async function importLists(listIds: string[], importList: ListImporter): Promise<number> {
  let imported = 0;
  for (const listId of listIds) {
    try {
      await importList(listId);
      imported += 1;
    } catch {
      // Left for the screen's line; the rest of the queue still runs.
    }
  }
  return imported;
}

/** Split out from the fetch so a caller with cards in hand can reuse it. */
async function composeReviewSets(
  cards: SrsCard[],
  linkedWords: LinkedWordRow[],
  options: LoadCourseReviewOptions,
  quota: { reviewedToday: number; dailyLimit: number; fromReplica: boolean },
): Promise<CourseReviewOverview> {
  const { resolved, unresolvedCardIds, unresolvedListIds, unresolvedCountByList } =
    resolveDueWords(cards, linkedWords, {
      onlyDeckId: options.onlyDeckId,
      countNameless: quota.fromReplica,
    });

  const due = pickSessionWords(resolved, options.sessionSize);
  let set: CourseReviewSet | null = null;
  if (due.length > 0) {
    const needed = padNeeded(due.length);
    const padCandidates =
      needed > 0
        ? await courseReviewRepository.getPaddingCandidates(
            decksOf(due),
            due.map((word) => word.wordId),
            // Over-fetch: `buildReviewSet` drops collisions, and the decks can be
            // smaller than the request.
            needed * 2,
          )
        : [];
    set = buildReviewSet(due, padCandidates);
  }

  return {
    set,
    totalDue: resolved.length,
    unresolvedCardIds,
    unresolvedListIds,
    unresolvedCountByList,
    reviewedToday: quota.reviewedToday,
    dailyLimit: quota.dailyLimit,
    fromReplica: quota.fromReplica,
  };
}

/**
 * Due words the phone cannot drill because their list is not on it, when that is
 * because there is no network (В): online the session imported what it could, and a
 * list it could not is offered on «nothing due» instead.
 */
export function missingListWordsOffline(overview: CourseReviewOverview | null): number {
  return overview?.fromReplica ? overview.unresolvedCardIds.length : 0;
}
