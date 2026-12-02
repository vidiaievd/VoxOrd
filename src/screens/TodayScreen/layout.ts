import type { HomeVariant } from './variant';

export type HomeBlockId =
  | 'offline'
  | 'header'
  | 'assistInline'
  | 'groupAccess'
  | 'resume'
  | 'aiPlan'
  | 'review'
  | 'teacherFeedback'
  | 'aiReviewed'
  | 'selfCheck'
  | 'nextClass'
  | 'assignment'
  | 'goal'
  | 'soloWriting'
  | 'workOnThis'
  | 'catalogPicks'
  | 'assistSuggestions'
  | 'aiCredits';

/**
 * The assignment block in variant A too. Off: in A assignments live in Notifications — a
 * deliberate asymmetry with C that the owner tests for usability (Home §15 q5).
 */
export const HOME_SHOW_ASSIGNMENT = false;

/**
 * Today's blocks that wait for a backend. `aiPlan` (D1): no practice-plan agent yet, so D
 * shows Continue and Review in its place (`HOME_FALLBACK`).
 */
export const TODAY_FEATURES = { aiPlan: false } as const;

/**
 * The order of Today's blocks per variant (Home spec §6.3). Each block decides for itself
 * whether it has anything to say; the screen only walks the list.
 */
export const HOME_LAYOUT: Record<HomeVariant, readonly HomeBlockId[]> = {
  school: [
    'offline',
    'header',
    'groupAccess',
    'resume',
    'review',
    'teacherFeedback',
    'selfCheck',
    'nextClass',
    ...(HOME_SHOW_ASSIGNMENT ? (['assignment'] as const) : []),
    'workOnThis',
  ],
  solo: [
    'offline',
    'header',
    'resume',
    'review',
    'selfCheck',
    'goal',
    'soloWriting',
    'workOnThis',
    'catalogPicks',
  ],
  school_ai: [
    'offline',
    'header',
    'assistInline',
    'groupAccess',
    'resume',
    'review',
    'teacherFeedback',
    'selfCheck',
    'nextClass',
    'assignment',
  ],
  // «Writing and speaking» here too: a learner on the free plan has «Check» (`ai.practice`) and so
  // is solo_ai, yet nobody reviews their hand-in (platform plan 91, 1a.5). Left out by the screen
  // when the model reviews hand-ins itself (`ai.review_direct`).
  //
  // «Self-check» in every variant (plan 96, П-15): a school's learner may have work handed in
  // before the school, which nobody reviews either.
  solo_ai: [
    'offline',
    'header',
    'aiPlan',
    'aiReviewed',
    'selfCheck',
    'soloWriting',
    'assistSuggestions',
    'aiCredits',
  ],
};

/** What stands in for a block that has nothing: no plan for today means Continue and Review. */
export const HOME_FALLBACK: Partial<Record<HomeBlockId, readonly HomeBlockId[]>> = {
  aiPlan: ['resume', 'review'],
};

/**
 * The blocks to render, with every block in `missing` replaced by its fallback — or dropped,
 * when it has none, since a block with nothing to say renders nothing anyway.
 */
export function layoutFor(
  variant: HomeVariant,
  missing: ReadonlySet<HomeBlockId> = new Set(),
): HomeBlockId[] {
  return HOME_LAYOUT[variant].flatMap((id) =>
    missing.has(id) ? [...(HOME_FALLBACK[id] ?? [])] : [id],
  );
}
