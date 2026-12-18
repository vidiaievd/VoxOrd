import type { SoundMark } from './waves';
import { growOf, pickView, startsSyllable, toneOf, viewsOf } from './wordView';

const mark = (over: Partial<SoundMark> = {}): SoundMark => ({
  symbol: 't',
  atMs: 0,
  durationMs: 100,
  weak: false,
  ...over,
});

describe('viewsOf / pickView (W1)', () => {
  it('offers only the views that have data, «Sounds» first', () => {
    expect(viewsOf({ peaks: [1], marks: [mark()] }, null)).toEqual(['sounds', 'wave']);
    expect(viewsOf({ peaks: [], marks: [mark()] }, null)).toEqual(['sounds']);
    expect(viewsOf(null, { peaks: [1], marks: [] })).toEqual(['wave']);
    expect(viewsOf(null, null)).toEqual([]);
  });

  it('keeps the choice when it has data, else the first view', () => {
    expect(pickView('wave', ['sounds', 'wave'])).toBe('wave');
    expect(pickView('wave', ['sounds'])).toBe('sounds');
    expect(pickView(null, ['sounds', 'wave'])).toBe('sounds');
    expect(pickView(null, [])).toBeNull();
  });
});

describe('tiles', () => {
  it('colours by Azure’s score and weakness', () => {
    expect(toneOf(mark({ accuracy: 95 }))).toBe('clear');
    expect(toneOf(mark({ accuracy: 70 }))).toBe('near');
    expect(toneOf(mark({ accuracy: 40, weak: true }))).toBe('weak');
    expect(toneOf(mark())).toBe('plain');
    expect(toneOf(mark({ weak: true }))).toBe('weak');
  });

  it('is as wide as the sound is long, never narrower than the floor', () => {
    expect(growOf(mark({ durationMs: 300 }))).toBe(300);
    expect(growOf(mark({ durationMs: 10 }))).toBe(60);
  });

  it('groups by syllable only when every sound knows its own', () => {
    const row = [mark({ syllable: 0 }), mark({ syllable: 0 }), mark({ syllable: 1 })];
    expect([0, 1, 2].map(i => startsSyllable(row, i))).toEqual([false, false, true]);
    const partial = [mark({ syllable: 0 }), mark(), mark({ syllable: 1 })];
    expect([0, 1, 2].map(i => startsSyllable(partial, i))).toEqual([false, false, false]);
  });
});
