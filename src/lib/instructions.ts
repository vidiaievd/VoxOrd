import type { ExerciseDisplay, ExerciseInstruction } from '../api/types';

/**
 * Which instruction line a learner reads (platform plan 100, rule Р4): the learner's own language,
 * then the language the exercise is written in (`sourceLanguage`), then English, then whatever comes
 * first. The same order content-service answers in — a copy of that rule for what the server did not
 * order: a unit downloaded before the server learned it, one kept under another interface language,
 * and the offline engine's key.
 */
export function pickInstruction(
  instructions: readonly ExerciseInstruction[] | null | undefined,
  learnerLanguage?: string | null,
  sourceLanguage?: string | null,
): ExerciseInstruction | null {
  if (!instructions?.length) return null;
  for (const language of [learnerLanguage, sourceLanguage, 'en']) {
    if (!language) continue;
    const hit = instructions.find(i => i.instructionLanguage === language);
    if (hit) return hit;
  }
  return instructions[0] ?? null;
}

/**
 * The exercise with its instructions put in the learner's order, so every runner body that reads
 * `instructions[0]` shows the chosen line. Nothing to reorder → the same object.
 */
export function withLearnerInstructions(display: ExerciseDisplay, learnerLanguage: string): ExerciseDisplay {
  const list = display.instructions;
  if (!list || list.length < 2) return display;
  const first = pickInstruction(list, learnerLanguage, display.sourceLanguage);
  if (!first || first === list[0]) return display;
  return { ...display, instructions: [first, ...list.filter(i => i !== first)] };
}
