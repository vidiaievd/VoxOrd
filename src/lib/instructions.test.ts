import type { ExerciseDisplay, ExerciseInstruction } from '../api/types';
import { pickInstruction, withLearnerInstructions } from './instructions';

const line = (instructionLanguage: string): ExerciseInstruction => ({
  id: instructionLanguage,
  exerciseId: 'x',
  instructionLanguage,
  instructionText: `text ${instructionLanguage}`,
  hintText: null,
});
const display = (languages: string[], sourceLanguage?: string): ExerciseDisplay =>
  ({
    id: 'x',
    templateCode: 'multiple_choice',
    targetLanguage: 'nb',
    content: {},
    sourceLanguage,
    instructions: languages.map(line),
  }) as ExerciseDisplay;

describe('pickInstruction', () => {
  it('prefers the learner language', () => {
    expect(pickInstruction([line('nb'), line('ru'), line('uk')], 'uk', 'ru')?.instructionLanguage).toBe('uk');
  });
  it('falls back to the exercise language, not to a random first line', () => {
    expect(pickInstruction([line('nb'), line('ru')], 'uk', 'ru')?.instructionLanguage).toBe('ru');
  });
  it('then English, then the first', () => {
    expect(pickInstruction([line('nb'), line('en')], 'uk', 'ru')?.instructionLanguage).toBe('en');
    expect(pickInstruction([line('nb'), line('ru')], 'uk', 'uk')?.instructionLanguage).toBe('nb');
  });
  it('is null without instructions', () => {
    expect(pickInstruction([], 'uk')).toBeNull();
    expect(pickInstruction(null, 'uk')).toBeNull();
  });
});

describe('withLearnerInstructions', () => {
  it('puts the chosen line first and keeps the rest', () => {
    const out = withLearnerInstructions(display(['en', 'ru', 'uk'], 'ru'), 'nb');
    expect(out.instructions?.map(i => i.instructionLanguage)).toEqual(['ru', 'en', 'uk']);
  });
  it('returns the same object when the order is right', () => {
    const d = display(['uk', 'ru'], 'ru');
    expect(withLearnerInstructions(d, 'uk')).toBe(d);
  });
});
