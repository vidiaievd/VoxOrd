jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: jest.fn(), setItem: jest.fn() }),
}));

jest.mock('../api/lessons', () => ({ getLessonReaderContent: jest.fn() }));

import { getLessonReaderContent } from '../api/lessons';
import {
  exerciseDisplayResource,
  grammarRuleResource,
  lessonReaderResource,
} from './courseResources';

// A unit downloaded under one interface language must still open offline after the learner
// switches the app's language (live check s23, finding 9): each language-keyed resource
// names the same material under every other interface language.
describe('fallbackKeys', () => {
  it('exercise display: the other interface languages, never its own key', () => {
    const resource = exerciseDisplayResource('ex-1', 'ru');
    expect(resource.key).toBe('exercise-display:ex-1:ru');
    expect(resource.fallbackKeys).toEqual(['exercise-display:ex-1:uk', 'exercise-display:ex-1:en']);
  });

  it('lesson reader and grammar rule keep course and id in every key', () => {
    expect(lessonReaderResource('l-1', 'c-1', 'uk').fallbackKeys).toEqual([
      'lesson-reader:l-1:c-1:ru',
      'lesson-reader:l-1:c-1:en',
    ]);
    expect(grammarRuleResource('r-1', 'c-1', 'en').fallbackKeys).toEqual([
      'grammar-rule-reader:r-1:c-1:ru',
      'grammar-rule-reader:r-1:c-1:uk',
    ]);
  });
});

// 1.8-165: the glossary comes in the word-translation language, not the interface's.
describe('lessonReaderResource with a separate translation language', () => {
  it('keeps the old key when the languages agree', () => {
    const resource = lessonReaderResource('l-1', 'c-1', 'uk', 'uk');
    expect(resource.key).toBe('lesson-reader:l-1:c-1:uk');
  });

  it('keys the copy by the translation language and falls back to the plain copies', () => {
    const resource = lessonReaderResource('l-1', 'c-1', 'uk', 'ru');
    expect(resource.key).toBe('lesson-reader:l-1:c-1:uk:words-ru');
    expect(resource.fallbackKeys).toEqual([
      'lesson-reader:l-1:c-1:uk',
      'lesson-reader:l-1:c-1:ru',
      'lesson-reader:l-1:c-1:en',
    ]);
  });

  it('asks the glossary in the translation language and the variant in the interface one', async () => {
    (getLessonReaderContent as jest.Mock).mockResolvedValue({ lessonId: 'l-1', glossary: [] });
    const containerOf = jest.fn().mockResolvedValue({ difficultyLevel: 'B1', targetLanguage: 'nb' });
    const data = await lessonReaderResource('l-1', 'c-1', 'uk', 'ru', containerOf).load();
    expect(getLessonReaderContent).toHaveBeenCalledWith('l-1', {
      studentNativeLanguage: 'uk',
      studentCurrentLevel: 'B1',
      glossaryLanguage: 'ru',
    });
    expect(data.targetLanguage).toBe('nb');
  });
});
