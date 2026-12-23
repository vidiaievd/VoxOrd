import type { CourseHomePayload, UnitContentsResult, UnitSummary } from '../api/types';
import { sameExercises, unitExercisesOf, unitsBeside } from './textRelated';

const item = (contentType: string, contentId: string) =>
  ({ id: `row-${contentId}`, contentType, contentId }) as never;

const contents = {
  moduleId: 'm1',
  moduleTitle: null,
  sections: [{ items: [item('lesson', 'text'), item('exercise', 'a'), item('exercise', 'b')] }],
  ungroupedItems: [item('exercise', 'c')],
} as unknown as UnitContentsResult;

const unit = (id: string, status = 'active') => ({ id, status }) as UnitSummary;

describe('unitExercisesOf', () => {
  it('keeps the linked exercises of the unit, in its order', () => {
    expect(unitExercisesOf(contents, ['c', 'a', 'elsewhere'])).toEqual(['a', 'c']);
  });
});

describe('sameExercises', () => {
  it('compares the sets, not their order', () => {
    expect(sameExercises(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameExercises(['a'], ['a', 'b'])).toBe(false);
  });
});

describe('unitsBeside', () => {
  const units = [unit('m1'), unit('m2'), unit('m3', 'locked'), unit('m4')];

  it('stays inside the level of the unit and skips locked units', () => {
    const course = {
      units,
      levels: [{ units: units.slice(0, 3) }, { units: units.slice(3) }],
    } as unknown as CourseHomePayload;
    expect(unitsBeside(course, 'm1').map(u => u.id)).toEqual(['m2']);
  });

  it('takes the unlevelled units of a course of one level', () => {
    const course = { units, levels: [] } as unknown as CourseHomePayload;
    expect(unitsBeside(course, 'm1').map(u => u.id)).toEqual(['m2', 'm4']);
  });
});
