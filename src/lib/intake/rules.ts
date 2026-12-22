import {
  checkLearnerGoals,
  checkLearnerInterests,
  INTAKE_LEVELS,
  type IntakeLevel,
  type LearnerGoal,
  type LearnerGoalsProblem,
  type LearnerInterestsProblem,
  orderOfInterests,
  OWN_INTEREST,
  splitInterests,
} from '../../contracts/enums/learner-intake';
import type { StudentIntake, StudentIntakeGoal, StudentIntakeInput, StudentIntakeLanguage } from '../../api/intake';

/*
 * The questionnaire's rules on the client (plan 97, Р13) — the same ones user-profile answers 422
 * with, so a screen never lets through what the server refuses. Goals and interests are
 * `checkLearnerGoals` / `checkLearnerInterests` from @ssz/contracts itself (vendored into src/contracts by
 * `npm run kernel:sync`). The rest is ssz-platform-web's `features/profile/lib/intake-rules.ts`
 * — keep the two in step.
 */

export const DISPLAY_NAME_MAX = 40;

export type IntakeProblemCode =
  | 'DISPLAY_NAME_REQUIRED'
  | 'DISPLAY_NAME_TOO_LONG'
  | 'EXPLANATION_LANGUAGE_REQUIRED'
  | 'NATIVE_LANGUAGE_REQUIRED'
  | 'LANGUAGES_REQUIRED'
  | 'LANGUAGE_REPEATED'
  | 'LEVEL_REQUIRED'
  | 'LEVEL_UNKNOWN'
  | LearnerGoalsProblem
  | 'DEADLINE_INVALID'
  | LearnerInterestsProblem
  | 'DAILY_GOAL_REQUIRED';

export type IntakeProblem = { code: IntakeProblemCode; field: string };

/** Screen 1 — about you. */
export function aboutProblem(input: Pick<StudentIntakeInput, 'displayName' | 'explanationLanguage' | 'nativeLanguage'>): IntakeProblem | null {
  const name = input.displayName.trim();
  if (!name) return { code: 'DISPLAY_NAME_REQUIRED', field: 'displayName' };
  if (name.length > DISPLAY_NAME_MAX) return { code: 'DISPLAY_NAME_TOO_LONG', field: 'displayName' };
  if (!input.explanationLanguage) return { code: 'EXPLANATION_LANGUAGE_REQUIRED', field: 'explanationLanguage' };
  if (!input.nativeLanguage) return { code: 'NATIVE_LANGUAGE_REQUIRED', field: 'nativeLanguage' };
  return null;
}

/**
 * Screen 4 — the goals of one language (plan 91, П-22): at least one, the first is the main one, each
 * with its own detail; the deadline, when given, is a real day. `field` names the goal,
 * `languages[0].goals[1].goalDetail`, or the set, `languages[0].goals`.
 */
export function goalProblem(
  language: { code: string; goals: readonly StudentIntakeGoal[]; deadline: string | null },
  index = 0,
): IntakeProblem | null {
  const field = `languages[${index}]`;
  const goals = checkLearnerGoals(language.code, language.goals);
  if (goals) {
    if (goals.index === null) return { code: goals.problem, field: `${field}.goals` };
    const where = goals.problem.startsWith('GOAL_NOTE')
      ? 'goalNote'
      : goals.problem === 'GOAL_UNKNOWN' || goals.problem === 'GOAL_REPEATED'
        ? 'goal'
        : 'goalDetail';
    return { code: goals.problem, field: `${field}.goals[${goals.index}].${where}` };
  }
  if (language.deadline !== null && !isIsoDay(language.deadline)) {
    return { code: 'DEADLINE_INVALID', field: `${field}.deadline` };
  }
  return null;
}

/** Screen 5 — three main topics (the own one among them when it is main), extra ones beside (plan 91, П-22б). */
export function interestsProblem(
  input: Pick<StudentIntakeInput, 'interests' | 'extraInterests' | 'interestNote' | 'interestNoteExtra'>,
): IntakeProblem | null {
  const found = checkLearnerInterests(input);
  return found ? { code: found.problem, field: found.field } : null;
}

/** The interests of a draft as the request carries them: the order of choices split, first three main. */
export function interestsOfDraft(
  draft: Pick<StudentIntakeDraft, 'interestOrder' | 'interestNote'>,
): Pick<StudentIntakeInput, 'interests' | 'extraInterests' | 'interestNote' | 'interestNoteExtra'> {
  const note = draft.interestNote.trim();
  const split = splitInterests(note ? draft.interestOrder : draft.interestOrder.filter((i) => i !== OWN_INTEREST));
  return { ...split, interestNote: note || null, interestNoteExtra: note ? split.interestNoteExtra : false };
}

/** A topic chip pressed: chosen ones go to the end of the order, a second press takes it out. */
export function toggleInterest(order: readonly string[], interest: string): string[] {
  return order.includes(interest) ? order.filter((i) => i !== interest) : [...order, interest];
}

/** The own topic typed or cleared: it takes the next place when it appears and leaves when emptied. */
export function withInterestNote(order: readonly string[], note: string): string[] {
  const has = order.includes(OWN_INTEREST);
  if (note.trim() && !has) return [...order, OWN_INTEREST];
  if (!note.trim() && has) return order.filter((i) => i !== OWN_INTEREST);
  return [...order];
}

/** A goal card pressed: chosen goals keep their order (the first is the main one), a second press takes it out. */
export function toggleGoal(goals: readonly StudentIntakeGoal[], goal: LearnerGoal): StudentIntakeGoal[] {
  return goals.some((g) => g.goal === goal)
    ? goals.filter((g) => g.goal !== goal)
    : [...goals, { goal, goalDetail: null, goalNote: null }];
}

/** The whole questionnaire, in the order the screens ask it. */
export function intakeProblem(input: StudentIntakeInput): IntakeProblem | null {
  const about = aboutProblem(input);
  if (about) return about;
  if (input.languages.length === 0) return { code: 'LANGUAGES_REQUIRED', field: 'languages' };
  if (new Set(input.languages.map((l) => l.code)).size !== input.languages.length) {
    return { code: 'LANGUAGE_REPEATED', field: 'languages' };
  }
  for (const [i, language] of input.languages.entries()) {
    if (language.level === undefined) return { code: 'LEVEL_REQUIRED', field: `languages[${i}].level` };
    if (language.level !== null && !(INTAKE_LEVELS as readonly string[]).includes(language.level)) {
      return { code: 'LEVEL_UNKNOWN', field: `languages[${i}].level` };
    }
    const goal = goalProblem(language, i);
    if (goal) return goal;
  }
  const interests = interestsProblem(input);
  if (interests) return interests;
  if (!Number.isInteger(input.dailyGoalMin) || input.dailyGoalMin < 1) {
    return { code: 'DAILY_GOAL_REQUIRED', field: 'dailyGoalMin' };
  }
  return null;
}

function isIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

/**
 * The native language offered from the explanation language (plan 97, §4, screen 1): a reader of
 * Ukrainian or Russian explanations is most likely a native speaker; English and Norwegian are
 * chosen as working languages just as often, so nothing is guessed for them.
 */
export function suggestedNativeLanguage(explanationLanguage: string): string {
  return explanationLanguage === 'en' || explanationLanguage === 'nb' ? '' : explanationLanguage;
}

/**
 * A new explanation language; the native language follows it until the learner sets that apart.
 */
export function withExplanationLanguage(
  draft: Pick<StudentIntakeDraft, 'explanationLanguage' | 'nativeLanguage'>,
  code: string,
): Partial<StudentIntakeDraft> {
  const followed = draft.nativeLanguage === suggestedNativeLanguage(draft.explanationLanguage);
  return { explanationLanguage: code, ...(followed && { nativeLanguage: suggestedNativeLanguage(code) }) };
}

/**
 * A new interface language; the explanations follow it until the learner chooses them apart, as
 * the native language follows the explanations (plan 91, 1.8-166: a learner who registered on an
 * English phone and switched the interface to Ukrainian got rehearsal remarks in English).
 */
export function withUiLocale(
  draft: Pick<StudentIntakeDraft, 'uiLocale' | 'explanationLanguage' | 'nativeLanguage'>,
  code: string,
): Partial<StudentIntakeDraft> {
  const followed = !draft.explanationLanguage || draft.explanationLanguage === draft.uiLocale;
  return { uiLocale: code, ...(followed && withExplanationLanguage(draft, code)) };
}

/**
 * The draft a saved questionnaire (or an empty one) starts the screens from. `defaults.uiLocale` is
 * the language the learner sees the app in: until the questionnaire is first completed it is the
 * one offered — the profile's value then is only what registration left (often `en` by default),
 * and «Next» untouched must not switch the app to a language nobody chose (plan 91, 1.8-96).
 */
export function draftFromIntake(intake: StudentIntake | null, defaults: { displayName: string; uiLocale: string }): StudentIntakeDraft {
  const uiLocale = (intake?.onboardingCompletedAt ? intake.uiLocale : '') || defaults.uiLocale;
  const explanationLanguage = intake?.explanationLanguage ?? uiLocale;
  return {
    displayName: intake?.displayName || defaults.displayName,
    uiLocale,
    explanationLanguage,
    nativeLanguage: intake?.nativeLanguage ?? suggestedNativeLanguage(explanationLanguage),
    languages: (intake?.languages ?? []).map((l) => ({ ...l, goals: l.goals.map((g) => ({ ...g })) })),
    languagesOfInterest: intake?.languagesOfInterest ?? [],
    interestOrder: intake
      ? orderOfInterests({
          interests: intake.interests,
          extraInterests: intake.extraInterests ?? [],
          interestNote: intake.interestNote,
          interestNoteExtra: intake.interestNoteExtra,
        })
      : [],
    interestNote: intake?.interestNote ?? '',
    dailyGoalMin: intake?.dailyGoalMin ?? null,
  };
}

/** A studied language on the screens; `level: undefined` = not answered yet (`null` = «I don't know»). */
export type DraftLanguage = Omit<StudentIntakeLanguage, 'level'> & { level: IntakeLevel | null | undefined };

/**
 * What the screens edit; `toIntakeInput` turns it into the request once every screen is passed.
 * Interests are kept in the order chosen (`OWN_INTEREST` = the own one): the first three are main.
 */
export type StudentIntakeDraft = Omit<
  StudentIntakeInput,
  'languages' | 'interests' | 'extraInterests' | 'interestNote' | 'interestNoteExtra' | 'dailyGoalMin'
> & {
  languages: DraftLanguage[];
  interestOrder: string[];
  interestNote: string;
  dailyGoalMin: number | null;
};

/** A language just ticked on screen 2 — nothing answered about it yet. */
export function newDraftLanguage(code: string): DraftLanguage {
  return { code, level: undefined, goals: [], deadline: null };
}

export function toIntakeInput(draft: StudentIntakeDraft): StudentIntakeInput {
  return {
    displayName: draft.displayName.trim(),
    uiLocale: draft.uiLocale,
    explanationLanguage: draft.explanationLanguage,
    nativeLanguage: draft.nativeLanguage,
    languages: draft.languages.map((l) => ({
      code: l.code,
      level: l.level ?? null,
      goals: l.goals.map((g) => ({
        goal: g.goal,
        goalDetail: g.goalDetail,
        goalNote: g.goalNote?.trim() ? g.goalNote.trim() : null,
      })),
      deadline: l.deadline,
    })),
    languagesOfInterest: draft.languagesOfInterest.filter((c) => !draft.languages.some((l) => l.code === c)),
    ...interestsOfDraft(draft),
    dailyGoalMin: draft.dailyGoalMin ?? 0,
  };
}
