import { useCallback } from 'react';
import { getEntitlements } from '../api/entitlements';
import { getPrecheckSetting } from '../api/precheck';
import { useAuth } from './useAuth';
import { useMyCourses } from './useMyCourses';
import { useSwrResource } from './useSwrResource';

/** The feature key the payer's plan needs before a learner rehearses with a model. */
const FEATURE = 'ai.practice';

/**
 * Whether «Check» with a model is drawn for the exercises of this course (platform plan 84,
 * VoxOrd step 7; plan 91, step 1a.5 for a learner on their own).
 *
 * Who pays is the learner's enrolment in the course. At a school the school pays: it has to
 * have switched the rehearsal on (`GET schools/:id/ai-precheck`) and have `ai.practice` in its
 * plan. Without a school the learner's own plan pays (engine, plan 91 step 1a.2), so the button
 * is drawn when their own rights carry `ai.practice`. While the course list is not there yet
 * nothing is drawn — the payer is not known.
 *
 * This only hides a button — the engine checks the same things and refuses with 403 (or answers
 * `refused`), so a wrong guess here lets nothing in. Offline nothing is drawn: the model is on
 * the server, and a take or draft that exists only on the phone cannot be sent to it.
 */
export function usePrecheckAvailability(courseId: string): boolean {
  const { status: authStatus, user, offline } = useAuth();
  const { courses } = useMyCourses();
  const enrolment = courses.find(c => c.enrollment.containerId === courseId)?.enrollment;
  const payer = enrolment === undefined ? null : enrolment.schoolId ?? 'self';
  const key =
    authStatus === 'signedIn' && user && payer !== null ? `precheck-avail:${user.id}:${payer}` : null;

  const loader = useCallback(async (): Promise<boolean> => {
    if (payer === 'self') {
      const rights = await getEntitlements();
      return rights?.features[FEATURE]?.enabled === true;
    }
    const [setting, rights] = await Promise.all([
      getPrecheckSetting(payer as string),
      getEntitlements(payer as string),
    ]);
    return setting?.enabled === true && rights?.features[FEATURE]?.enabled === true;
    // The payer is read through the key: a new object with the same id asks nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const { data } = useSwrResource<boolean>(key, loader);
  return key !== null && !offline && data === true;
}
