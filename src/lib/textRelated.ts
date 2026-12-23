import type { CourseHomePayload, UnitContentsResult, UnitSummary } from '../api/types';
import { itemsInOrder } from './nextItem';

/**
 * The exercises of a text that stand in its unit, in the unit's order: only those have a
 * place in the course to be done and to count (platform plan 101, step 41a).
 */
export function unitExercisesOf(
  contents: UnitContentsResult,
  linkedIds: readonly string[],
): string[] {
  const linked = new Set(linkedIds);
  return itemsInOrder(contents)
    .filter(item => item.contentType === 'exercise' && linked.has(item.contentId))
    .map(item => item.contentId);
}

export function sameExercises(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every(id => set.has(id));
}

export function ruleIdsOf(contents: UnitContentsResult): string[] {
  return itemsInOrder(contents)
    .filter(item => item.contentType === 'grammar_rule')
    .map(item => item.contentId);
}

/**
 * The other units a rule of this unit's text may stand in: those of the same level, or —
 * a course of one level has no sections — those outside every level.
 */
export function unitsBeside(
  course: Pick<CourseHomePayload, 'units' | 'levels'>,
  unitId: string,
): UnitSummary[] {
  const level = course.levels.find(l => l.units.some(u => u.id === unitId));
  const levelled = new Set(course.levels.flatMap(l => l.units.map(u => u.id)));
  const units = level ? level.units : course.units.filter(u => !levelled.has(u.id));
  return units.filter(u => u.id !== unitId && u.status !== 'locked');
}
