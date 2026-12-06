import {
  checkLearnerGoal,
  INTAKE_LEVELS,
  type IntakeLevel,
  INTAKE_LIMITS,
  LEARNER_INTERESTS,
  type LearnerGoalProblem,
} from '../../contracts/enums/learner-intake';
import type { StudentIntake, StudentIntakeInput, StudentIntakeLanguage } from '../../api/intake';

/*
 * The questionnaire's rules on the client (plan 97, Р13) — the same ones user-profile answers 422
 * with, so a screen never lets through what the server refuses. Goal ↔ exam / field is
 * `checkLearnerGoal` from @ssz/contracts itself (vendored into src/contracts by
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
  | 'GOAL_REQUIRED'
  | LearnerGoalProblem
  | 'DEADLINE_INVALID'
  | 'INTERESTS_UNKNOWN'
  | 'INTERESTS_TOO_MANY'
  | 'INTEREST_NOTE_TOO_LONG'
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

/** Screen 4 — the goal of one language; the deadline, when given, is a real day. */
export function goalProblem(
  language: { code: string; goal: string | null; goalDetail: string | null; goalNote: string | null; deadline: string | null },
  index = 0,
): IntakeProblem | null {
  const field = `languages[${index}]`;
  if (!language.goal) return { code: 'GOAL_REQUIRED', field: `${field}.goal` };
  const goal = checkLearnerGoal({
    language: language.code,
    goal: language.goal,
    goalDetail: language.goalDetail,
    goalNote: language.goalNote,
  });
  if (goal) {
    const where = goal.startsWith('GOAL_NOTE') ? 'goalNote' : goal === 'GOAL_UNKNOWN' ? 'goal' : 'goalDetail';
    return { code: goal, field: `${field}.${where}` };
  }
  if (language.deadline !== null && !isIsoDay(language.deadline)) {
    return { code: 'DEADLINE_INVALID', field: `${field}.deadline` };
  }
  return null;
}

/** Screen 5 — up to five topics, the learner's own one counted among them. */
export function interestsProblem(input: Pick<StudentIntakeInput, 'interests' | 'interestNote'>): IntakeProblem | null {
  if (input.interests.some((i) => !(LEARNER_INTERESTS as readonly string[]).includes(i))) {
    return { code: 'INTERESTS_UNKNOWN', field: 'interests' };
  }
  const note = input.interestNote?.trim() ?? '';
  if (note.length > INTAKE_LIMITS.interestNote) return { code: 'INTEREST_NOTE_TOO_LONG', field: 'interestNote' };
  if (input.interests.length + (note ? 1 : 0) > INTAKE_LIMITS.interests) {
    return { code: 'INTERESTS_TOO_MANY', field: 'interests' };
  }
  return null;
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
    languages: (intake?.languages ?? []).map((l) => ({ ...l })),
    languagesOfInterest: intake?.languagesOfInterest ?? [],
    interests: intake?.interests ?? [],
    interestNote: intake?.interestNote ?? '',
    dailyGoalMin: intake?.dailyGoalMin ?? null,
  };
}

/** A studied language on the screens; `level: undefined` = not answered yet (`null` = «I don't know»). */
export type DraftLanguage = Omit<StudentIntakeLanguage, 'level'> & { level: IntakeLevel | null | undefined };

/** What the screens edit; `toIntakeInput` turns it into the request once every screen is passed. */
export type StudentIntakeDraft = Omit<StudentIntakeInput, 'languages' | 'interestNote' | 'dailyGoalMin'> & {
  languages: DraftLanguage[];
  interestNote: string;
  dailyGoalMin: number | null;
};

/** A language just ticked on screen 2 — nothing answered about it yet. */
export function newDraftLanguage(code: string): DraftLanguage {
  return { code, level: undefined, goal: null, goalDetail: null, goalNote: null, deadline: null };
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
      goal: l.goal!,
      goalDetail: l.goalDetail,
      goalNote: l.goalNote?.trim() ? l.goalNote.trim() : null,
      deadline: l.deadline,
    })),
    languagesOfInterest: draft.languagesOfInterest.filter((c) => !draft.languages.some((l) => l.code === c)),
    interests: draft.interests,
    interestNote: draft.interestNote.trim() ? draft.interestNote.trim() : null,
    dailyGoalMin: draft.dailyGoalMin ?? 0,
  };
}
