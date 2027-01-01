import { contents, item, unit } from './__fixtures__/unitContents';
import { exercisesInARow, itemsInOrder, nextAfterSet, nextItem, nextStep } from './nextItem';

describe('itemsInOrder', () => {
  it('lists sections in order, then the ungrouped rest', () => {
    const c = contents([[item('a', 'available')], [item('b', 'available')]], [item('z', 'available')]);
    expect(itemsInOrder(c).map((i) => i.id)).toEqual(['a', 'b', 'z']);
  });
});

describe('nextItem', () => {
  it('takes the material already begun over an earlier open one', () => {
    const course = { units: [unit(0, 'active')] };
    const c = contents([[item('a', 'available'), item('b', 'in_progress')]]);
    expect(nextItem(course, { u0: c })).toEqual({ unitId: 'u0', item: c.sections[0].items[1] });
  });

  it('else the first open material, skipping what is done or handed in', () => {
    const course = { units: [unit(0, 'active')] };
    const c = contents([
      [item('a', 'completed'), item('b', 'submitted')],
      [item('c', 'locked'), item('d', 'available')],
    ]);
    expect(nextItem(course, { u0: c })?.item.id).toBe('d');
  });

  it('offers an exercise done with mistakes only when nothing new is left', () => {
    const course = { units: [unit(0, 'active')] };
    const tried = { ...item('a', 'in_progress'), lastScore: 60 };
    const c = contents([[tried, item('b', 'available')]]);
    expect(nextItem(course, { u0: c })?.item.id).toBe('b');
    expect(nextItem(course, { u0: contents([[tried, item('b', 'completed')]]) })?.item.id).toBe('a');
  });

  it('never opens a container heading', () => {
    const course = { units: [unit(0, 'active')] };
    const c = contents([[item('box', 'available', 'container'), item('l', 'available', 'lesson')]]);
    expect(nextItem(course, { u0: c })?.item.id).toBe('l');
  });

  it('moves on to a later open unit when the first active one has nothing left', () => {
    const course = { units: [unit(2, 'locked'), unit(1, 'active'), unit(0, 'active')] };
    const done = contents([[item('a', 'completed'), item('b', 'submitted')]]);
    const next = contents([[item('c', 'available')]]);
    expect(nextItem(course, { u0: done, u1: next })).toEqual({ unitId: 'u1', item: next.sections[0].items[0] });
  });

  it('stops at a unit whose contents are not known rather than skip past it', () => {
    const course = { units: [unit(0, 'active'), unit(1, 'active')] };
    const done = contents([[item('a', 'completed')]]);
    expect(nextItem(course, { u0: done, u2: contents([[item('x', 'available')]]) })).toBeNull();
  });

  it('has nothing for a finished course', () => {
    expect(nextItem({ units: [unit(0, 'done'), unit(1, 'done')] }, {})).toBeNull();
  });
});

describe('nextAfterSet', () => {
  it('takes the first open material after the set', () => {
    const c = contents([
      [item('t', 'available', 'lesson'), item('a', 'in_progress'), item('b', 'available')],
      [item('done', 'completed', 'lesson'), item('w', 'available', 'vocabulary_list')],
    ]);
    expect(nextAfterSet(c, ['c-a', 'c-b'])?.id).toBe('w');
  });

  it('never names an exercise of the set itself, even one left open', () => {
    const c = contents([[item('a', 'available'), item('b', 'completed')]]);
    expect(nextAfterSet(c, ['c-a', 'c-b'])).toBeNull();
  });

  it('names one done with mistakes last of all', () => {
    const tried = { ...item('x', 'in_progress'), lastScore: 40 };
    const c = contents([[item('t', 'available', 'lesson'), item('a', 'completed'), tried]]);
    expect(nextAfterSet(c, ['c-a'])?.id).toBe('t');
    expect(nextAfterSet(contents([[item('a', 'completed'), tried]]), ['c-a'])?.id).toBe('x');
  });

  it('falls back to an open material before the set', () => {
    const c = contents([[item('t', 'available', 'lesson'), item('a', 'completed')]]);
    expect(nextAfterSet(c, ['c-a'])?.id).toBe('t');
  });

  it('skips containers and locked materials', () => {
    const c = contents([
      [item('a', 'completed'), item('box', 'available', 'container'), item('l', 'locked', 'lesson'), item('g', 'available', 'grammar_rule')],
    ]);
    expect(nextAfterSet(c, ['c-a'])?.id).toBe('g');
  });
});

describe('nextStep', () => {
  const list = item('v', 'available', 'vocabulary_list');

  it('follows the plan across sections, done or not', () => {
    const c = contents([[item('g', 'completed', 'lesson'), list], [item('a', 'completed')]]);
    expect(nextStep(c, 'lesson', 'c-g')?.id).toBe('v');
    expect(nextStep(c, 'vocabulary_list', 'c-v')?.id).toBe('a');
  });

  it('is null at the end, before a locked step and for a material the unit does not hold', () => {
    const c = contents([[list, item('a', 'locked')]]);
    expect(nextStep(c, 'exercise', 'c-a')).toBeNull();
    expect(nextStep(c, 'vocabulary_list', 'c-v')).toBeNull();
    expect(nextStep(c, 'lesson', 'c-x')).toBeNull();
  });
});

describe('exercisesInARow', () => {
  it('stops at the nearest text, list or rule and at the end of the section', () => {
    const a = item('a', 'available');
    const c = contents([
      [item('z', 'available'), item('t', 'available', 'lesson'), a, item('b', 'available')],
      [item('y', 'available')],
    ]);
    expect(exercisesInARow(c, a).map((i) => i.id)).toEqual(['a', 'b']);
  });
});
