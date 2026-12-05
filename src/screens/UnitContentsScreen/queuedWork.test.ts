import { withQueuedWork } from './queuedWork';
import type { UnitContentsItem, UnitContentsResult } from '../../api/types';

const item = (id: string, over: Partial<UnitContentsItem> = {}): UnitContentsItem => ({
  id,
  contentType: 'exercise',
  contentId: `ex-${id}`,
  title: id,
  lessonKind: null,
  durationMinutes: null,
  xpReward: null,
  status: 'available',
  masteryPercent: null,
  ...over,
});

const unit = (items: UnitContentsItem[], ungrouped: UnitContentsItem[] = []): UnitContentsResult => ({
  moduleId: 'm1',
  moduleTitle: '1C',
  sections: [{ id: 's1', title: 'Øvelser', items }],
  ungroupedItems: ungrouped,
});

describe('withQueuedWork (platform plan 91, 1.8-85)', () => {
  it('counts an exercise handed in on the phone as handed in, and names its row', () => {
    const data = unit([item('a'), item('b', { status: 'in_progress' }), item('c')], [item('d')]);

    const out = withQueuedWork(data, new Set(['ex-a', 'ex-b', 'ex-d']));

    expect(out.data.sections[0].items.map(i => i.status)).toEqual(['submitted', 'submitted', 'available']);
    expect(out.data.ungroupedItems[0].status).toBe('submitted');
    expect([...out.queued].sort()).toEqual(['a', 'b', 'd']);
  });

  it("keeps the server's status for work it already counts", () => {
    const data = unit([item('a', { status: 'completed' })]);

    const out = withQueuedWork(data, new Set(['ex-a']));

    expect(out.data).toBe(data);
    expect(out.queued.size).toBe(0);
  });

  it('leaves texts and rules alone, even with the same id', () => {
    const data = unit([item('a', { contentType: 'lesson', contentId: 'ex-a' })]);

    expect(withQueuedWork(data, new Set(['ex-a'])).data.sections[0].items[0].status).toBe('available');
  });

  it('returns the same object when nothing is queued', () => {
    const data = unit([item('a')]);
    expect(withQueuedWork(data, new Set()).data).toBe(data);
  });
});
