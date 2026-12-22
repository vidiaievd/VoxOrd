import { useDueCount } from './useDueCount';
import { useCourseReviewSets } from './useCourseReviewSets';

/**
 * How many words are due for review, in every set (platform plan 91, 1.8-184): the split of
 * `useDueCount`, which knows the server's whole queue. The review queue itself gives only its
 * first hundred cards, and is read for a server too old to split its count.
 */
export function useDueWords(): number {
  const { split } = useDueCount();
  const { overview } = useCourseReviewSets();
  return split?.words ?? overview?.totalDue ?? 0;
}
