// A copy of ssz-platform-web features/profile/lib/intake-rules.test.ts — the rules must answer alike.
import {
  draftFromIntake,
  goalProblem,
  intakeProblem,
  interestsProblem,
  newDraftLanguage,
  suggestedNativeLanguage,
  toIntakeInput,
  type StudentIntakeDraft,
} from './rules';

const language = { code: 'nb', goal: 'exam', goalDetail: 'norskproven_b1_b2', goalNote: null, deadline: null };

function draft(change: Partial<StudentIntakeDraft> = {}): StudentIntakeDraft {
  return {
    displayName: ' Olena ',
    uiLocale: 'ru',
    explanationLanguage: 'uk',
    nativeLanguage: 'uk',
    languages: [{ ...language, level: 'A2' } as StudentIntakeDraft['languages'][number]],
    languagesOfInterest: [],
    interests: [],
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
    expect(goalProblem({ ...language, goalDetail: 'ielts' })).toEqual({
      code: 'GOAL_DETAIL_UNKNOWN',
      field: 'languages[0].goalDetail',
    });
  });

  it('`other` needs its text, and points at the note', () => {
    expect(goalProblem({ ...language, goalDetail: 'other' }, 1)).toEqual({
      code: 'GOAL_NOTE_REQUIRED',
      field: 'languages[1].goalNote',
    });
  });

  it('no goal yet', () => {
    expect(goalProblem({ ...language, goal: null, goalDetail: null })?.code).toBe('GOAL_REQUIRED');
  });

  it.each(['2027-02-30', '27-05-18', 'soon'])('a deadline %s is not a day', (deadline) => {
    expect(goalProblem({ ...language, deadline })?.code).toBe('DEADLINE_INVALID');
  });
});

describe('interestsProblem', () => {
  it('the own topic counts among the five', () => {
    const five = ['work', 'family', 'travel', 'news', 'sport'];
    expect(interestsProblem({ interests: five, interestNote: null })).toBeNull();
    expect(interestsProblem({ interests: five, interestNote: 'chess' })?.code).toBe('INTERESTS_TOO_MANY');
  });

  it('an unknown topic code is refused', () => {
    expect(interestsProblem({ interests: ['gardening'], interestNote: null })?.code).toBe('INTERESTS_UNKNOWN');
  });
});

describe('intakeProblem', () => {
  it('a full questionnaire passes', () => {
    expect(intakeProblem(toIntakeInput(draft()))).toBeNull();
  });

  it('a language without an answered level is refused, «I don’t know» is an answer', () => {
    const unanswered = { ...newDraftLanguage('nb'), goal: 'life' as const };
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
      draft({ interestNote: '  chess ', languagesOfInterest: ['nb', 'de'], interests: ['news'] }),
    );
    expect(input.displayName).toBe('Olena');
    expect(input.interestNote).toBe('chess');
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
      interestNote: null,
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
        languages: [{ code: 'nb', level: null, goal: 'life', goalDetail: null, goalNote: null, deadline: null }],
        languagesOfInterest: ['de'],
        interests: ['news'],
        interestNote: null,
        dailyGoalMin: 15,
      },
      { displayName: 'x', uiLocale: 'en' },
    );
    expect(d).toMatchObject({ uiLocale: 'ru', explanationLanguage: 'ru', nativeLanguage: 'uk', dailyGoalMin: 15, interestNote: '' });
    expect(d.languages[0]?.level).toBeNull();
  });
});
