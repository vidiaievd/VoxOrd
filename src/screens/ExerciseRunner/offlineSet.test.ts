import { endedOnNetwork, isLastWorkable, setProgress } from './offlineSet';

describe('offline set counting (plan 91, 1.8-170)', () => {
  const ids = ['a', 'n1', 'b', 'n2'];
  const blocked = new Set(['n1', 'n2']);

  it('counts every item when nothing is blocked', () => {
    expect(setProgress(ids, 2, new Set())).toEqual({ current: 3, total: 4 });
  });

  it('counts only workable items offline', () => {
    expect(setProgress(ids, 0, blocked)).toEqual({ current: 1, total: 2 });
    expect(setProgress(ids, 2, blocked)).toEqual({ current: 2, total: 2 });
  });

  it('the last workable item is last even with blocked ones after it', () => {
    expect(isLastWorkable(ids, 2, blocked)).toBe(true);
    expect(isLastWorkable(ids, 0, blocked)).toBe(false);
    expect(isLastWorkable(ids, 2, new Set())).toBe(false);
  });

  it('ends on «needs the network» only with nothing answered', () => {
    expect(endedOnNetwork({ phase: 'complete', results: [], skipped: ['n1'] })).toBe(true);
    expect(endedOnNetwork({ phase: 'complete', results: [{}], skipped: ['n1'] })).toBe(false);
    expect(endedOnNetwork({ phase: 'complete', results: [], skipped: [] })).toBe(false);
  });
});
