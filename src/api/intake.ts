import { apiClient } from './client';
import { isRecord, isString, stringOrNull } from './guards';
import { LEARNER_GOALS, type IntakeLevel, type LearnerGoal } from '../contracts/enums/learner-intake';

/*
 * The learner's onboarding questionnaire (plan 97, §4): user-profile
 * `GET/PUT profiles/me/student/intake`, and the languages that have a course to study
 * (content `GET catalog/languages`, Р14). Codes only — the screens word them.
 */

/** One reason the learner studies a language (plan 91, П-22). */
export interface StudentIntakeGoal {
  goal: LearnerGoal;
  /** The exam (`exam`) or the field of work (`work`). */
  goalDetail: string | null;
  /** Text of an `other` exam or field. */
  goalNote: string | null;
}

export interface StudentIntakeLanguage {
  code: string;
  /** `null` — «I don't know» (a placement test later). */
  level: IntakeLevel | null;
  /**
   * In the learner's order: the first is the main goal (course choice reads it), the others stand
   * beside it. Empty only for a language added before the questionnaire existed.
   */
  goals: StudentIntakeGoal[];
  /** `YYYY-MM-DD`, one per language; `null` — no deadline, or not said. */
  deadline: string | null;
}

export interface StudentIntake {
  /** `null` — onboarding not done: the app opens it on this mark alone. */
  onboardingCompletedAt: string | null;
  displayName: string;
  uiLocale: string;
  /** `null` — the interface language. */
  explanationLanguage: string | null;
  nativeLanguage: string | null;
  languages: StudentIntakeLanguage[];
  languagesOfInterest: string[];
  /** Main interests — up to three, the own one counted when it is main (plan 91, П-22б). */
  interests: string[];
  extraInterests: string[];
  interestNote: string | null;
  /** The own interest is an extra one. */
  interestNoteExtra: boolean;
  dailyGoalMin: number | null;
}

/** What `PUT …/intake` takes — the whole questionnaire; the studied languages replace the saved set. */
export interface StudentIntakeInput {
  displayName: string;
  uiLocale: string;
  explanationLanguage: string;
  nativeLanguage: string;
  languages: StudentIntakeLanguage[];
  languagesOfInterest: string[];
  interests: string[];
  extraInterests: string[];
  interestNote: string | null;
  interestNoteExtra: boolean;
  dailyGoalMin: number;
}

const INTAKE_PATH = '/api/v1/profiles/me/student/intake';
const CATALOG_LANGUAGES_PATH = '/api/v1/catalog/languages';

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isString) : []);

/**
 * The goals of a language: `goals` (plan 91, П-22); a server before it answers one `goal`, read as
 * the main one. Entries without a known code are dropped.
 */
function goalsOf(l: Record<string, unknown>): StudentIntakeGoal[] {
  const known = LEARNER_GOALS as readonly string[];
  const raw = Array.isArray(l.goals) ? l.goals.filter(isRecord) : isString(l.goal) ? [l] : [];
  return raw.flatMap((g) =>
    isString(g.goal) && known.includes(g.goal)
      ? [{ goal: g.goal as LearnerGoal, goalDetail: stringOrNull(g.goalDetail), goalNote: stringOrNull(g.goalNote) }]
      : [],
  );
}

/** The server's answer, read defensively: anything unrecognised reads as «not answered». */
export function parseIntake(raw: unknown): StudentIntake {
  const r = isRecord(raw) ? raw : {};
  const goal = r.dailyGoalMin;
  return {
    onboardingCompletedAt: stringOrNull(r.onboardingCompletedAt),
    displayName: stringOrNull(r.displayName) ?? '',
    uiLocale: stringOrNull(r.uiLocale) ?? '',
    explanationLanguage: stringOrNull(r.explanationLanguage),
    nativeLanguage: stringOrNull(r.nativeLanguage),
    languages: (Array.isArray(r.languages) ? r.languages : []).filter(isRecord).flatMap((l) =>
      isString(l.code)
        ? [
            {
              code: l.code,
              level: stringOrNull(l.level) as IntakeLevel | null,
              goals: goalsOf(l),
              deadline: stringOrNull(l.deadline),
            },
          ]
        : [],
    ),
    languagesOfInterest: strings(r.languagesOfInterest),
    interests: strings(r.interests),
    extraInterests: strings(r.extraInterests),
    interestNote: stringOrNull(r.interestNote),
    interestNoteExtra: r.interestNoteExtra === true,
    dailyGoalMin: typeof goal === 'number' && Number.isInteger(goal) && goal > 0 ? goal : null,
  };
}

export async function getMyIntake(): Promise<StudentIntake> {
  return parseIntake(await apiClient.get<unknown>(INTAKE_PATH));
}

/** Saves the whole questionnaire; the first save marks onboarding done. */
export async function saveMyIntake(input: StudentIntakeInput): Promise<StudentIntake> {
  return parseIntake(await apiClient.put<unknown>(INTAKE_PATH, input));
}

/** Languages with a published public course, most courses first. */
export async function getCatalogLanguages(): Promise<string[]> {
  const raw = await apiClient.get<unknown>(CATALOG_LANGUAGES_PATH);
  const list = isRecord(raw) && Array.isArray(raw.languages) ? raw.languages : [];
  return list.filter(isRecord).flatMap((l) => (isString(l.code) ? [l.code] : []));
}

/**
 * The phone's time zone goes to the profile while it still has the service default (`UTC`) —
 * the questionnaire does not ask it, but «today» and reminders count by it. Best effort.
 */
export async function fillTimezone(deviceZone: string): Promise<void> {
  if (!deviceZone) return;
  try {
    const profile = await apiClient.get<unknown>('/api/v1/profiles/me');
    const saved = isRecord(profile) ? stringOrNull(profile.timezone) : null;
    if (saved && saved !== 'UTC') return;
    await apiClient.patch('/api/v1/profiles/me', { timezone: deviceZone });
  } catch {
    // The questionnaire is saved already; the zone waits for the next save.
  }
}
