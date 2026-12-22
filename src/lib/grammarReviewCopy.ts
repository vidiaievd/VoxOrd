import { getGrammarRuleReview, type GrammarRuleReview } from '../api/grammarReview';
import { isServerOutOfReach } from '../api/isNetworkError';
import { readCacheSnapshot, writeCacheSnapshot } from './swrCache';
import { authStore } from '../store/authStore';

/**
 * A due rule's review — its mastery and the set of exercises to practise — kept on the phone
 * per learner, so «Go to practice» opens offline (platform plan 91, 1.8-169). Only the server
 * builds the set (it reads the rule's exercise cards); the copy is the last one it built. Its
 * order may be stale offline — the replay is judged again on the server, nothing counts twice.
 */
function reviewKey(ruleId: string): string | null {
  const userId = authStore.getState().user?.id;
  return userId ? `grammar-review:${userId}:${ruleId}` : null;
}

export interface KeptGrammarReview {
  review: GrammarRuleReview;
  /** Read from the phone's copy: the server could not be reached. */
  fromCopy: boolean;
}

/** The server's review, kept for later; out of reach — the kept one; neither — the error. */
export async function getGrammarRuleReviewOrCopy(ruleId: string): Promise<KeptGrammarReview> {
  const key = reviewKey(ruleId);
  try {
    const review = await getGrammarRuleReview(ruleId);
    if (key) await writeCacheSnapshot(key, review);
    return { review, fromCopy: false };
  } catch (e) {
    if (!isServerOutOfReach(e) || !key) throw e;
    const kept = await readCacheSnapshot<GrammarRuleReview>(key);
    if (!kept) throw e;
    return { review: kept, fromCopy: true };
  }
}
