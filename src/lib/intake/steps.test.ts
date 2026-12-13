import { intakeSteps, monthsFromNow, stepProblem } from './steps';
import { draftFromIntake, newDraftLanguage } from './rules';

describe('intake steps (plan 97, §4)', () => {
  it('asks level and goal per language, language by language', () => {
    expect(intakeSteps(2, 'onboarding').map((s) => ('index' in s ? `${s.kind}${s.index}` : s.kind))).toEqual([
      'about', 'languages', 'level0', 'goal0', 'level1', 'goal1', 'interests', 'rhythm', 'done',
    ]);
    expect(intakeSteps(1, 'edit').at(-1)).toEqual({ kind: 'rhythm' });
  });

  it('holds each screen until it is answered', () => {
    const draft = { ...draftFromIntake(null, { displayName: '', uiLocale: 'ru' }), languages: [newDraftLanguage('nb')] };
    expect(stepProblem({ kind: 'about' }, draft)?.code).toBe('DISPLAY_NAME_REQUIRED');
    expect(stepProblem({ kind: 'level', index: 0 }, draft)?.code).toBe('LEVEL_REQUIRED');
    // «I don't know» is an answer.
    draft.languages[0]!.level = null;
    expect(stepProblem({ kind: 'level', index: 0 }, draft)).toBeNull();
    expect(stepProblem({ kind: 'goal', index: 0 }, draft)?.code).toBe('GOALS_REQUIRED');
    expect(stepProblem({ kind: 'rhythm' }, draft)?.code).toBe('DAILY_GOAL_REQUIRED');
    expect(stepProblem({ kind: 'interests' }, draft)).toBeNull();
  });

  it('counts a deadline in months from today', () => {
    expect(monthsFromNow(3, new Date(2026, 11, 3))).toBe('2027-03-03');
    expect(monthsFromNow(12, new Date(2026, 0, 31))).toBe('2027-01-31');
  });
});
