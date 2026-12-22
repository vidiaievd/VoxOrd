import { isFreeOwnPlan, type OwnSubscription } from '../../api/ownSubscription';
import { isPlaced, type StudentSchool } from '../../api/schools';

type T = (path: string, vars?: Record<string, string | number>) => string;

/** The avatar's letter: the name's first, else the e-mail's, else nothing. */
export function avatarLetter(
  name: string | null,
  email: string | null,
): string {
  const source = (name ?? email ?? '').trim();
  return source ? Array.from(source)[0].toUpperCase() : '';
}

/** Profile §5.2 block 2: no name → the e-mail leads and the line under it has no e-mail. */
export function identityLines(
  name: string | null,
  email: string | null,
  t: T,
): { title: string; meta: string } {
  if (name)
    return {
      title: name,
      meta: email
        ? `${email} · ${t('profile.viaEmail')}`
        : t('profile.viaEmail'),
    };
  return { title: email ?? '', meta: t('profile.viaEmail') };
}

export interface SubscriptionCard {
  /** Lit gradient only for a plan the learner holds; the free plan is a plain card. */
  lit: boolean;
  title: string;
  meta: string | null;
  tag: string | null;
}

/** Block 3, by what is real (no billing, decision D2): no renewal, no «Pro» unless it is the plan's name. */
export function subscriptionCard(
  sub: OwnSubscription,
  t: T,
  formatDate: (iso: string) => string,
): SubscriptionCard {
  // A learner on `free_individual` holds a subscription to it: «free» is the plan's code, not
  // a missing subscription (platform plan 91, 1.8-67).
  if (isFreeOwnPlan(sub) || !sub.planName) {
    return { lit: false, title: t('profile.sub.free'), meta: null, tag: null };
  }
  return {
    lit: true,
    title: sub.planName,
    meta: sub.endsAt
      ? t('profile.sub.until', { date: formatDate(sub.endsAt) })
      : null,
    tag: sub.status === 'trial' ? t('profile.sub.trial') : null,
  };
}

export interface SchoolRow {
  schoolId: string;
  /** The group the row stands for; null for a placed school whose groups are not read. */
  groupId: string | null;
  name: string;
  meta: string;
}

/**
 * Block 4: one row per group the learner studies in — «Group X · Teacher» — so a learner in
 * several groups of one school sees and opens each (platform plan 91, 1.8-168; it was one row
 * per school, its first group).
 */
export function schoolRows(
  schools: readonly StudentSchool[] | null,
  t: T,
): SchoolRow[] {
  const metaOf = (label: string, teacher: string | undefined) =>
    teacher
      ? t('profile.schoolMeta', { group: label, teacher })
      : label
      ? t('profile.schoolGroup', { group: label })
      : t('profile.schoolNoGroup');
  return (schools ?? []).filter(isPlaced).flatMap((s): SchoolRow[] =>
    s.groups.length === 0
      ? [{ schoolId: s.schoolId, groupId: null, name: s.schoolName, meta: metaOf(s.groupName ?? '', undefined) }]
      : s.groups.map(g => ({
          schoolId: s.schoolId,
          groupId: g.groupId,
          name: s.schoolName,
          meta: metaOf(g.groupName ?? '', g.teachers[0]?.name),
        })),
  );
}
