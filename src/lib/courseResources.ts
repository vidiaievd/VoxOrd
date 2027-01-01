import { getContainer } from '../api/courses';
import { getCourseHome } from '../api/courseHome';
import { getExerciseAnswers, getExerciseDisplay, getProbeHistory } from '../api/exercises';
import type { ProbeHistorySnapshot } from '../offline/engine/engine';
import { exerciseKeyCacheKey, type ExerciseKey } from '../offline/engine/grading';
import { getGrammarRuleExplanation, type GrammarRuleExplanation } from '../api/grammarRules';
import {
  getLessonExerciseIds,
  getLessonGrammarExamples,
  getLessonReaderContent,
  getLessonTextSpans,
  type LessonReaderContent,
  type TextGrammarExample,
  type LessonTextSpan,
} from '../api/lessons';
import type { Container, CourseHomePayload, ExerciseDisplay, UnitContentsResult } from '../api/types';
import { getUnitContents } from '../api/unitContents';
import {
  getVocabularyList,
  getVocabularyListReader,
  type VocabularyListReaderContent,
  type VocabularyListSummary,
} from '../api/vocabulary';
import { UI_LANGUAGES } from '../i18n/uiLanguage';

/**
 * What each course screen reads, as a cache key and the request behind it — shared by the
 * screens' hooks and the course download (offline plan, B3). The download writes its results
 * under the very keys the screens read, so a downloaded unit opens offline through the
 * screen's ordinary cache, with nothing for the screen to know about downloading.
 *
 * A key must change whenever the response would: a stale value under the right key is shown
 * as fresh until revalidated, one under the wrong key is never seen.
 */
export interface CourseResource<T> {
  key: string;
  load: () => Promise<T>;
  /**
   * Keys of the same material kept under another interface language, read in this order
   * only when there is neither a network nor a copy under `key`. A unit downloaded in
   * Ukrainian must still open offline after the learner switches the app to Russian —
   * instructions in the other language beat «not on the phone».
   */
  fallbackKeys?: readonly string[];
}

/** The same key for every other interface language, in `UI_LANGUAGES` order. */
function otherLanguageKeys(uiLanguage: string, keyFor: (language: string) => string): string[] {
  return UI_LANGUAGES.filter(language => language !== uiLanguage).map(keyFor);
}

/** Resolves a course container — the download passes one that asks once per course. */
export type ContainerSource = (courseId: string) => Promise<Container>;

/** The reader's content plus the course's language, which the reader response does not carry. */
export type LessonReaderData = LessonReaderContent & {
  /** Optional only for content cached before it was kept. */
  targetLanguage?: string;
};

export function courseHomeResource(courseId: string): CourseResource<CourseHomePayload> {
  return { key: `course-home:${courseId}`, load: () => getCourseHome(courseId) };
}

export function unitContentsResource(unitId: string): CourseResource<UnitContentsResult> {
  return { key: `unit-contents:${unitId}`, load: () => getUnitContents(unitId) };
}

/**
 * The reader asks for the course's CEFR level (from its container) alongside the UI language
 * as the student's native language — what the web reader gets from a student profile. The
 * glossary comes in the learner's word-translation language, the same one the word card adds
 * a word in (plan 91, 1.8-165): asked by the interface language, a learner reading words in
 * Russian under a Ukrainian interface saw «translation unavailable» on every glossary word.
 *
 * The key stays the old one when both languages agree, so copies downloaded before keep
 * opening; a different translation language adds its own suffix. Offline, a copy with the
 * glossary in another language still beats none.
 */
export function lessonReaderResource(
  lessonId: string,
  courseId: string,
  uiLanguage: string,
  translationLanguage: string = uiLanguage,
  containerOf: ContainerSource = getContainer,
): CourseResource<LessonReaderData> {
  const plainKey = (language: string) => `lesson-reader:${lessonId}:${courseId}:${language}`;
  const sameLanguage = translationLanguage === uiLanguage;
  const key = sameLanguage
    ? plainKey(uiLanguage)
    : `${plainKey(uiLanguage)}:words-${translationLanguage}`;
  return {
    key,
    fallbackKeys: [
      ...(sameLanguage ? [] : [plainKey(uiLanguage)]),
      ...otherLanguageKeys(uiLanguage, plainKey),
    ],
    load: async () => {
      const container = await containerOf(courseId);
      const content = await getLessonReaderContent(lessonId, {
        studentNativeLanguage: uiLanguage,
        studentCurrentLevel: container.difficultyLevel,
        glossaryLanguage: translationLanguage,
      });
      return { ...content, targetLanguage: container.targetLanguage };
    },
  };
}

/** «In this text: …» — the names are in the interface language. */
export function lessonGrammarResource(
  lessonId: string,
  uiLanguage: string,
): CourseResource<TextGrammarExample[]> {
  const keyFor = (language: string) => `lesson-grammar:${lessonId}:${language}`;
  return {
    key: keyFor(uiLanguage),
    fallbackKeys: otherLanguageKeys(uiLanguage, keyFor),
    load: () => getLessonGrammarExamples(lessonId, uiLanguage),
  };
}

/** The author's notes on the text of one variant; they are written in no interface language. */
export function lessonSpansResource(
  lessonId: string,
  variantId: string,
): CourseResource<LessonTextSpan[]> {
  return {
    key: `lesson-spans:${lessonId}:${variantId}`,
    load: () => getLessonTextSpans(lessonId, variantId),
  };
}

export function lessonExercisesResource(lessonId: string): CourseResource<string[]> {
  return { key: `lesson-exercises:${lessonId}`, load: () => getLessonExerciseIds(lessonId) };
}

export function grammarRuleResource(
  ruleId: string,
  courseId: string,
  uiLanguage: string,
  containerOf: ContainerSource = getContainer,
): CourseResource<GrammarRuleExplanation> {
  const keyFor = (language: string) => `grammar-rule-reader:${ruleId}:${courseId}:${language}`;
  return {
    key: keyFor(uiLanguage),
    fallbackKeys: otherLanguageKeys(uiLanguage, keyFor),
    load: async () => {
      const container = await containerOf(courseId);
      return getGrammarRuleExplanation(ruleId, {
        studentNativeLanguage: uiLanguage,
        studentCurrentLevel: container.difficultyLevel,
      });
    },
  };
}

export function vocabularyListResource(
  listId: string,
  translationLanguage: string,
): CourseResource<VocabularyListReaderContent> {
  return {
    key: `vocab-reader:${listId}:${translationLanguage}`,
    load: () =>
      getVocabularyListReader(listId, {
        translationLanguage,
        includeExamples: true,
        examplesLimit: 3,
      }),
  };
}

/**
 * A course vocabulary list's metadata — its language and level, which the reader answer does
 * not carry. Kept beside the reader so a list opened offline still knows which language its
 * words are in: «My words» and the list's deck both need it.
 */
export function vocabularyListSummaryResource(
  listId: string,
): CourseResource<VocabularyListSummary> {
  return { key: `vocab-list:${listId}`, load: () => getVocabularyList(listId) };
}

export function exerciseDisplayResource(
  exerciseId: string,
  uiLanguage: string,
): CourseResource<ExerciseDisplay> {
  const keyFor = (language: string) => `exercise-display:${exerciseId}:${language}`;
  return {
    key: keyFor(uiLanguage),
    fallbackKeys: otherLanguageKeys(uiLanguage, keyFor),
    load: () => getExerciseDisplay(exerciseId, uiLanguage),
  };
}

/**
 * The key of an exercise graded on the phone offline (`lib/offlineGrading`). Read by the
 * runner only when the server cannot grade; never shown.
 */
export function exerciseKeyResource(exerciseId: string): CourseResource<ExerciseKey> {
  return {
    key: exerciseKeyCacheKey(exerciseId),
    load: async () => {
      const answers = await getExerciseAnswers(exerciseId);
      return {
        templateCode: answers.templateCode,
        content: answers.content,
        expectedAnswers: answers.expectedAnswers,
        answerCheckSettings: answers.answerCheckSettings,
        instructions: answers.instructions,
        sourceLanguage: answers.sourceLanguage ?? null,
      };
    },
  };
}

/**
 * The learner's `minimal_pairs` record for a `weakest` set (offline plan, B6), stamped with when
 * it was asked: the phone counts its own sittings only from then on, so none is counted twice.
 */
export function probeHistoryResource(exerciseId: string): CourseResource<ProbeHistorySnapshot> {
  return {
    key: `probe-history:${exerciseId}`,
    load: async () => {
      const fetchedAt = new Date().toISOString();
      const history = await getProbeHistory(exerciseId);
      return { fetchedAt, targetLanguage: history.targetLanguage, sittings: history.sittings };
    },
  };
}
