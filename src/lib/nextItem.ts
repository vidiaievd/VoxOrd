import type {
  CourseHomePayload,
  UnitContentsItem,
  UnitContentsResult,
} from '../api/types';

export interface NextItem {
  unitId: string;
  item: UnitContentsItem;
}

/** A unit's materials in the order its screen lists them: sections, then the ungrouped rest. */
export function itemsInOrder(contents: UnitContentsResult): UnitContentsItem[] {
  return [...contents.sections.flatMap((s) => s.items), ...contents.ungroupedItems];
}

/** A container is a heading the learner cannot open; everything else opens on its own. */
const opensOnItsOwn = (i: UnitContentsItem) => i.contentType !== 'container';

/** Done to the end, but below the pass mark: open to another try, not half-way through. */
export const hasMistakes = (i: UnitContentsItem) =>
  i.status === 'in_progress' && typeof i.lastScore === 'number';

const isBegun = (i: UnitContentsItem) => i.status === 'in_progress' && !hasMistakes(i);

/**
 * In one unit: the material already begun, else the first open one; an exercise done with
 * mistakes is offered again only once nothing new is left. Handed-in work waits.
 */
export function nextInUnit(contents: UnitContentsResult): UnitContentsItem | null {
  const items = itemsInOrder(contents).filter(opensOnItsOwn);
  return (
    items.find(isBegun) ??
    items.find((i) => i.status === 'available') ??
    items.find(hasMistakes) ??
    null
  );
}

/**
 * The material «Continue» opens (Courses spec §9): in the first active unit, the material
 * begun, else the first open one; when that unit has nothing left, the first open material
 * of a later unit that is not locked. null when nothing is left — or when the contents of a
 * unit on the way are not known, since anything beyond it could skip work still to do.
 */
export function nextItem(
  course: Pick<CourseHomePayload, 'units'>,
  unitContents: Readonly<Record<string, UnitContentsResult | undefined>>,
): NextItem | null {
  const units = [...course.units].sort((a, b) => a.position - b.position);
  const start = units.findIndex((u) => u.status === 'active');
  if (start === -1) return null;

  for (const unit of units.slice(start)) {
    if (unit.status !== 'active') continue;
    const contents = unitContents[unit.id];
    if (!contents) return null;
    const item = nextInUnit(contents);
    if (item) return { unitId: unit.id, item };
  }
  return null;
}

/**
 * The step after this one in the unit's own order — what «Next» under an explanation, a word
 * list or a text opens. Done or not makes no difference: it follows the author's plan. null
 * when the material is the unit's last, or the next one is locked.
 */
export function nextStep(
  contents: UnitContentsResult,
  contentType: UnitContentsItem['contentType'],
  contentId: string,
): UnitContentsItem | null {
  const items = itemsInOrder(contents).filter(opensOnItsOwn);
  const at = items.findIndex((i) => i.contentType === contentType && i.contentId === contentId);
  const next = at === -1 ? undefined : items[at + 1];
  return next && next.status !== 'locked' ? next : null;
}

/**
 * The exercises run as one set with this one: those standing in a row with it, up to the
 * nearest text, list or rule and never past the section. A set over the whole unit walked the
 * learner by the dialogue between two exercises, and out of «Day 1» into «Day 2».
 */
export function exercisesInARow(
  contents: UnitContentsResult,
  exercise: UnitContentsItem,
): UnitContentsItem[] {
  const group = [...contents.sections.map((s) => s.items), contents.ungroupedItems].find((items) =>
    items.some((i) => i.id === exercise.id),
  );
  if (!group) return [exercise];
  const at = group.findIndex((i) => i.id === exercise.id);
  let from = at;
  let to = at;
  while (group[from - 1]?.contentType === 'exercise') from -= 1;
  while (group[to + 1]?.contentType === 'exercise') to += 1;
  return group.slice(from, to + 1);
}

/**
 * The material «Next» opens after a set of exercises (Courses spec §8.6): the first open one
 * after the set's last exercise in the unit's order, else the first open one left anywhere in
 * the unit, else one done with mistakes. The set's own exercises never count — a wrong one is
 * reopened from its own row.
 */
export function nextAfterSet(
  contents: UnitContentsResult,
  exerciseIds: readonly string[],
): UnitContentsItem | null {
  const items = itemsInOrder(contents).filter(opensOnItsOwn);
  const inSet = (i: UnitContentsItem) =>
    i.contentType === 'exercise' && exerciseIds.includes(i.contentId);
  const open = (i: UnitContentsItem) => !inSet(i) && (isBegun(i) || i.status === 'available');
  let last = -1;
  items.forEach((i, at) => {
    if (inSet(i)) last = at;
  });
  return items.slice(last + 1).find(open) ?? items.find(open) ?? items.find((i) => !inSet(i) && hasMistakes(i)) ?? null;
}
