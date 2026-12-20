// A copy of ssz-platform-web features/profile/lib/intake-rules.test.ts — the rules must answer alike.
import {
  draftFromIntake,
  goalProblem,
  intakeProblem,
  interestsOfDraft,
  interestsProblem,
  newDraftLanguage,
  suggestedNativeLanguage,
  withUiLocale,
  toggleGoal,
  toggleInterest,
  toIntakeInput,
  withInterestNote,
  type StudentIntakeDraft,
} from './rules';
import { OWN_INTEREST } from '../../contracts/enums/learner-intake';
import type { StudentIntakeGoal } from '../../api/intake';

const exam: StudentIntakeGoal = { goal: 'exam', goalDetail: 'norskproven_b1_b2', goalNote: null };
const language = { code: 'nb', goals: [exam], deadline: null };
const withGoals = (...goals: Array<Partial<StudentIntakeGoal> & Pick<StudentIntakeGoal, 'goal'>>) => ({
  ...language,
  goals: goals.map((g) => ({ goalDetail: null, goalNote: null, ...g })),
});

function draft(change: Partial<StudentIntakeDraft> = {}): StudentIntakeDraft {
  return {
    displayName: ' Olena ',
    uiLocale: 'ru',
    explanationLanguage: 'uk',
    nativeLanguage: 'uk',
    languages: [{ ...language, level: 'A2' } as StudentIntakeDraft['languages'][number]],
    languagesOfInterest: [],
    interestOrder: [],
    interestNote: '',
    dailyGoalMin: 10,
    ...change,
  };
}

describe('goalProblem', () => {
  it('an exam of the language passes', () => {
    expect(goalProblem(language)).toBeNull();
  });

  it('an exam of another language is refused (the shared contracts rule)', () => {
    expect(goalProblem(withGoals({ goal: 'exam', goalDetail: 'ielts' }))).toEqual({
      code: 'GOAL_DETAIL_UNKNOWN',
      field: 'languages[0].goals[0].goalDetail',
    });
  });

  it('`other` needs its text, and points at the note of that goal (plan 91, П-22)', () => {
    expect(goalProblem(withGoals({ goal: 'life' }, { goal: 'work', goalDetail: 'other' }), 1)).toEqual({
      code: 'GOAL_NOTE_REQUIRED',
      field: 'languages[1].goals[1].goalNote',
    });
  });

  it('main goal and extra ones, each with its own detail', () => {
    expect(goalProblem(withGoals({ goal: 'work', goalDetail: 'it' }, { goal: 'life' }, exam))).toBeNull();
  });

  it('no goal yet', () => {
    expect(goalProblem({ ...language, goals: [] })).toEqual({ code: 'GOALS_REQUIRED', field: 'languages[0].goals' });
  });

  it.each(['2027-02-30', '27-05-18', 'soon'])('a deadline %s is not a day', (deadline) => {
    expect(goalProblem({ ...language, deadline })?.code).toBe('DEADLINE_INVALID');
  });
});

describe('toggleGoal', () => {
  it('the first chosen is the main one; taking it out makes the next one main', () => {
    const two = toggleGoal(toggleGoal([], 'work'), 'life');
    expect(two.map((g) => g.goal)).toEqual(['work', 'life']);
    expect(toggleGoal(two, 'work').map((g) => g.goal)).toEqual(['life']);
  });
});

describe('interests (plan 91, П-22б)', () => {
  it('the first three chosen are main, the rest extra, the own topic in its place', () => {
    let order = toggleInterest([], 'work');
    order = withInterestNote(order, 'c');
    for (const tag of ['travel', 'news', 'sport']) order = toggleInterest(order, tag);
    expect(interestsOfDraft({ interestOrder: order, interestNote: ' chess ' })).toEqual({
      interests: ['work', 'travel'],
      extraInterests: ['news', 'sport'],
      interestNote: 'chess',
      interestNoteExtra: false,
    });
    // Taking out a main topic moves the next one up
    expect(interestsOfDraft({ interestOrder: toggleInterest(order, 'work'), interestNote: 'chess' }).interests).toEqual([
      'travel',
      'news',
    ]);
  });

  it('the own topic typed after three is extra; emptied, it leaves the order', () => {
    const order = withInterestNote(['work', 'travel', 'news'], 'chess');
    expect(order.at(-1)).toBe(OWN_INTEREST);
    expect(interestsOfDraft({ interestOrder: order, interestNote: 'chess' }).interestNoteExtra).toBe(true);
    expect(withInterestNote(order, '  ')).toEqual(['work', 'travel', 'news']);
    expect(interestsOfDraft({ interestOrder: order, interestNote: '' })).toMatchObject({ interestNote: null, interestNoteExtra: false });
  });

  it('three main with the own one, extra without a limit (the shared contracts rule)', () => {
    const base = { extraInterests: ['family', 'books', 'nature', 'culture', 'cooking'], interestNoteExtra: false };
    expect(interestsProblem({ ...base, interests: ['work', 'travel'], interestNote: 'chess' })).toBeNull();
    expect(interestsProblem({ ...base, interests: ['work', 'travel', 'news'], interestNote: 'chess' })?.code).toBe(
      'INTERESTS_TOO_MANY',
    );
    expect(interestsProblem({ ...base, interests: ['gardening'], interestNote: null })?.code).toBe('INTERESTS_UNKNOWN');
  });
});

describe('intakeProblem', () => {
  it('a full questionnaire passes', () => {
    expect(intakeProblem(toIntakeInput(draft()))).toBeNull();
  });

  it('a language without an answered level is refused, «I don’t know» is an answer', () => {
    const unanswered = { ...newDraftLanguage('nb'), goals: [{ goal: 'life' as const, goalDetail: null, goalNote: null }] };
    expect(intakeProblem({ ...toIntakeInput(draft()), languages: [{ ...unanswered, level: undefined as never }] })?.code).toBe(
      'LEVEL_REQUIRED',
    );
    expect(intakeProblem(toIntakeInput(draft({ languages: [{ ...unanswered, level: null }] })))).toBeNull();
  });

  it('needs a studied language and minutes', () => {
    expect(intakeProblem(toIntakeInput(draft({ languages: [] })))?.code).toBe('LANGUAGES_REQUIRED');
    expect(intakeProblem(toIntakeInput(draft({ dailyGoalMin: null })))?.code).toBe('DAILY_GOAL_REQUIRED');
  });
});

describe('toIntakeInput', () => {
  it('trims the texts and drops a wished language that is now studied', () => {
    const input = toIntakeInput(
      draft({ interestNote: '  chess ', languagesOfInterest: ['nb', 'de'], interestOrder: ['news', OWN_INTEREST] }),
    );
    expect(input.displayName).toBe('Olena');
    expect(input.interestNote).toBe('chess');
    expect([input.interests, input.extraInterests, input.interestNoteExtra]).toEqual([['news'], [], false]);
    expect(input.languagesOfInterest).toEqual(['de']);
  });

  it('an empty own topic is null', () => {
    expect(toIntakeInput(draft({ interestNote: '   ' })).interestNote).toBeNull();
  });
});

describe('suggestedNativeLanguage', () => {
  it('follows Ukrainian or Russian explanations, guesses nothing for English or Norwegian', () => {
    expect(suggestedNativeLanguage('uk')).toBe('uk');
    expect(suggestedNativeLanguage('ru')).toBe('ru');
    expect(suggestedNativeLanguage('en')).toBe('');
    expect(suggestedNativeLanguage('nb')).toBe('');
  });
});

describe('draftFromIntake', () => {
  it('starts an empty questionnaire from the page language', () => {
    const d = draftFromIntake(null, { displayName: 'olena', uiLocale: 'uk' });
    expect(d).toMatchObject({
      displayName: 'olena',
      uiLocale: 'uk',
      explanationLanguage: 'uk',
      nativeLanguage: 'uk',
      languages: [],
      dailyGoalMin: null,
    });
  });

  it('offers the language the app is in until the questionnaire is first completed (plan 91, 1.8-96)', () => {
    const saved = {
      onboardingCompletedAt: null,
      displayName: 'A3',
      uiLocale: 'en',
      explanationLanguage: null,
      nativeLanguage: null,
      languages: [],
      languagesOfInterest: [],
      interests: [],
      extraInterests: [],
      interestNote: null,
      interestNoteExtra: false,
      dailyGoalMin: null,
    };
    // Registered before plan 97: the profile says `en` only because no language came with registration.
    expect(draftFromIntake(saved, { displayName: '', uiLocale: 'ru' })).toMatchObject({ uiLocale: 'ru', explanationLanguage: 'ru' });
    // Once completed, the learner's own answer stands.
    expect(
      draftFromIntake({ ...saved, onboardingCompletedAt: '2026-12-03T10:00:00.000Z' }, { displayName: '', uiLocale: 'ru' }).uiLocale,
    ).toBe('en');
  });

  it('keeps what was saved, the explanation language included', () => {
    const d = draftFromIntake(
      {
        onboardingCompletedAt: '2026-12-03T10:00:00.000Z',
        displayName: 'Olena',
        uiLocale: 'ru',
        explanationLanguage: null,
        nativeLanguage: 'uk',
        languages: [{ code: 'nb', level: null, goals: [{ goal: 'life', goalDetail: null, goalNote: null }], deadline: null }],
        languagesOfInterest: ['de'],
        interests: ['news', 'travel', 'work'],
        extraInterests: ['books'],
        interestNote: 'chess',
        interestNoteExtra: true,
        dailyGoalMin: 15,
      },
      { displayName: 'x', uiLocale: 'en' },
    );
    expect(d).toMatchObject({ uiLocale: 'ru', explanationLanguage: 'ru', nativeLanguage: 'uk', dailyGoalMin: 15, interestNote: 'chess' });
    // The saved sides read back as the order of choices: main ones, then extra ones, the own one where it stood
    expect(d.interestOrder).toEqual(['news', 'travel', 'work', 'books', OWN_INTEREST]);
    expect(d.languages[0]?.level).toBeNull();
  });
});

describe('withUiLocale (plan 91, 1.8-166)', () => {
  it('takes the explanations and the native language along while they follow', () => {
    expect(withUiLocale({ uiLocale: 'en', explanationLanguage: 'en', nativeLanguage: '' }, 'uk')).toEqual({
      uiLocale: 'uk',
      explanationLanguage: 'uk',
      nativeLanguage: 'uk',
    });
  });

  it('keeps a native language the learner set apart', () => {
    expect(withUiLocale({ uiLocale: 'en', explanationLanguage: 'en', nativeLanguage: 'pl' }, 'ru')).toEqual({
      uiLocale: 'ru',
      explanationLanguage: 'ru',
    });
  });

  it('leaves explanations chosen apart alone', () => {
    expect(withUiLocale({ uiLocale: 'uk', explanationLanguage: 'en', nativeLanguage: '' }, 'ru')).toEqual({ uiLocale: 'ru' });
  });
});
