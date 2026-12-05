import type { UnitContentsItem, UnitContentsResult } from '../../api/types';

const isDone = (i: UnitContentsItem) => i.status === 'completed' || i.status === 'submitted';

/**
 * The unit as the server last showed it, with the exercises handed in on the phone and still
 * in the queue counted as handed in (platform plan 91, 1.8-85): offline the screen kept «0 of
 * 8» and «Available» over work already done. `queued` names the rows to sign «leaves once
 * online»; an exercise the server already counts keeps the server's status.
 */
export function withQueuedWork(
  data: UnitContentsResult,
  handedIn: ReadonlySet<string>,
): { data: UnitContentsResult; queued: ReadonlySet<string> } {
  const queued = new Set<string>();
  if (handedIn.size === 0) return { data, queued };
  const mark = (item: UnitContentsItem): UnitContentsItem => {
    if (item.contentType !== 'exercise' || isDone(item) || !handedIn.has(item.contentId)) return item;
    queued.add(item.id);
    return { ...item, status: 'submitted' };
  };
  const sections = data.sections.map(s => ({ ...s, items: s.items.map(mark) }));
  const ungroupedItems = data.ungroupedItems.map(mark);
  if (queued.size === 0) return { data, queued };
  return { data: { ...data, sections, ungroupedItems }, queued };
}
