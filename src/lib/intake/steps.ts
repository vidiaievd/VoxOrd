import {
  aboutProblem,
  goalProblem,
  interestsOfDraft,
  interestsProblem,
  type IntakeProblem,
  type StudentIntakeDraft,
} from './rules';

/*
 * The questionnaire's screens in order and what keeps each from «Next» (plan 97, §4) — the
 * web's `intake-flow.tsx` order: level and goal are asked once per studied language, one
 * language after the other; «done» closes the first onboarding only.
 */

export type IntakeStep =
  | { kind: 'about' }
  | { kind: 'languages' }
  | { kind: 'level'; index: number }
  | { kind: 'goal'; index: number }
  | { kind: 'interests' }
  | { kind: 'rhythm' }
  | { kind: 'done' };

export function intakeSteps(languages: number, mode: 'onboarding' | 'edit'): IntakeStep[] {
  const perLanguage = Array.from({ length: languages }, (_, index) => [
    { kind: 'level', index } as const,
    { kind: 'goal', index } as const,
  ]).flat();
  return [
    { kind: 'about' },
    { kind: 'languages' },
    ...perLanguage,
    { kind: 'interests' },
    { kind: 'rhythm' },
    ...(mode === 'onboarding' ? [{ kind: 'done' } as const] : []),
  ];
}

/** Why the learner cannot leave this screen with «Next»; `null` — they can. */
export function stepProblem(step: IntakeStep, draft: StudentIntakeDraft): IntakeProblem | null {
  switch (step.kind) {
    case 'about':
      return aboutProblem(draft);
    case 'languages':
      return draft.languages.length === 0 ? { code: 'LANGUAGES_REQUIRED', field: 'languages' } : null;
    case 'level': {
      const language = draft.languages[step.index];
      return language && language.level === undefined
        ? { code: 'LEVEL_REQUIRED', field: `languages[${step.index}].level` }
        : null;
    }
    case 'goal': {
      const language = draft.languages[step.index];
      return language ? goalProblem(language, step.index) : null;
    }
    case 'interests':
      return interestsProblem(interestsOfDraft(draft));
    case 'rhythm':
      return draft.dailyGoalMin === null ? { code: 'DAILY_GOAL_REQUIRED', field: 'dailyGoalMin' } : null;
    default:
      return null;
  }
}

/** A day `months` from `today`, `YYYY-MM-DD` (the deadline's quick choices; no date picker here). */
export function monthsFromNow(months: number, today: Date = new Date()): string {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth() + months, today.getDate()));
  return d.toISOString().slice(0, 10);
}
