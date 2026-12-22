import { useEffect, useState } from 'react';
import { getCourseUnitIds } from '../api/courseHome';
import { getDueGrammarRules } from '../api/grammarReview';
import {
  GRAMMAR_ROWS,
  pickGrammarRows,
  type CourseGrammarDue,
  type GrammarDueRowData,
} from '../lib/grammarDue';
import { PRACTICE_FEATURES } from '../screens/PracticeScreen/features';
import { useMyCourses } from './useMyCourses';
import { readCacheSnapshot, writeCacheSnapshot } from '../lib/swrCache';
import { authStore } from '../store/authStore';
import { getGrammarRuleReviewOrCopy } from '../lib/grammarReviewCopy';
import { courseDownloader } from '../services/courseDownload';

async function keepReviews(ruleIds: readonly string[]): Promise<void> {
  for (const ruleId of ruleIds) {
    try {
      const { review, fromCopy } = await getGrammarRuleReviewOrCopy(ruleId);
      if (!fromCopy) await courseDownloader.keepReviewSet(review.reviewPool);
    } catch {
      // Not kept this time; the screen asks the server itself when opened online.
    }
  }
}

/** The last due rules read, per learner — the section offline (platform plan 91, 1.8-158). */
function grammarDueKey(): string | null {
  const userId = authStore.getState().user?.id;
  return userId ? `grammar-due:${userId}` : null;
}

export interface GrammarDue {
  /** At most three, lowest mastery first. */
  rows: GrammarDueRowData[];
  /** Every due rule the phone can show — the hero's «N rules». */
  total: number;
}

/**
 * «Grammar to review» on the Practice root (Practice §6.3, plan 05 step 7): the due rules of
 * every active course, merged. One request per course, and the course's unit order only for
 * a course that has a due rule. A course that fails is left out; when every course failed the
 * last full read answers, else `null`, and with the switch off — the section is then not drawn.
 */
export function useGrammarDue(nonce: number): GrammarDue | null {
  const { courses } = useMyCourses();
  const [due, setDue] = useState<GrammarDue | null>(null);
  const courseKey = courses.map(c => c.container.id).join(',');

  useEffect(() => {
    if (!PRACTICE_FEATURES.grammarDue || courses.length === 0) {
      setDue(null);
      return;
    }
    let live = true;
    Promise.allSettled(
      courses.map(async ({ container }): Promise<CourseGrammarDue> => {
        const rules = await getDueGrammarRules(container.id);
        const unitIds = rules.length === 0 ? [] : await getCourseUnitIds(container);
        return { courseId: container.id, rules, unitIds };
      }),
    ).then(async results => {
      if (!live) return;
      const key = grammarDueKey();
      const loaded = results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
      if (loaded.length === 0) {
        // Every course failed — offline, most likely: the rules read last time stand in, so
        // the section does not vanish with the connection (1.8-158). Their practice opens
        // from what the course download keeps.
        const kept = key ? await readCacheSnapshot<GrammarDue>(key) : null;
        if (live) setDue(kept);
        return;
      }
      const all = pickGrammarRows(loaded, new Date(), Infinity);
      const next = { rows: all.slice(0, GRAMMAR_ROWS), total: all.length };
      setDue(next);
      // Only a read of every course is kept: a partial one would hide the others' rules.
      if (key && loaded.length === results.length) await writeCacheSnapshot(key, next);
      // Each shown rule's review set goes to the phone too, with its exercises' texts: its
      // «Go to practice» then opens offline (1.8-169). In the background, failures ignored.
      void keepReviews(next.rows.map(row => row.ruleId));
    });
    return () => {
      live = false;
    };
    // `courseKey` stands for `courses`: the cached list is a new array on every revalidation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseKey, nonce]);

  return due;
}
