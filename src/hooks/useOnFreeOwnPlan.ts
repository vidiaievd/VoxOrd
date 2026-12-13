import { useCallback } from 'react';
import { getOwnSubscription, isFreeOwnPlan, type OwnSubscription } from '../api/ownSubscription';
import { useAuth } from './useAuth';
import { useSwrResource } from './useSwrResource';

/**
 * Whether the learner's own account is on the free plan — the only reader of the quiet line
 * about paid AI review (platform plan 91, phase 1a, point 7; the web's `useOnFreeOwnPlan`).
 *
 * Shares the Subscription screen's cache key, so the answer is usually there already. While it
 * is not known, offline with nothing cached, on a paid plan or a trial: false — when unsure, say
 * nothing. The rule is `isFreeOwnPlan`.
 */
export function useOnFreeOwnPlan(): boolean {
  const { status: authStatus, user } = useAuth();
  const userId = authStatus === 'signedIn' && user ? user.id : null;
  const loader = useCallback(() => getOwnSubscription(), []);
  const { data } = useSwrResource<OwnSubscription | null>(userId ? `own-subscription:${userId}` : null, loader);
  return userId !== null && isFreeOwnPlan(data);
}
