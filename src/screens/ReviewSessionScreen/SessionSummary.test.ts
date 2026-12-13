import { hardWordIds, hardWordsReturn } from './SessionSummary';

jest.mock('../../hooks/useReviewQueue', () => ({ useReviewQueue: () => 0 }));
jest.mock('../../repositories/DeepSessionRepository', () => ({ deepSessionRepository: {} }));

/**
 * 1.8-82: the summary said «back tomorrow» while FSRS learning steps brought 12 of 13 hard
 * words back within ten minutes. The title now follows the latest due date of the hard words.
 */
describe('hardWordsReturn', () => {
  // 5 Dec 2026, 14:00 local time.
  const now = new Date(2026, 11, 5, 14, 0).getTime();
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).getTime();

  it('says today when every hard word is due before midnight', () => {
    expect(hardWordsReturn([now + 60_000, now + 600_000, at(5, 23)], now)).toBe('today');
  });

  it('says tomorrow when the latest one is due tomorrow', () => {
    expect(hardWordsReturn([now + 60_000, at(6, 9)], now)).toBe('tomorrow');
  });

  it('says only «sooner than the rest» past tomorrow', () => {
    expect(hardWordsReturn([now + 60_000, at(8, 9)], now)).toBe('later');
  });

  it('says only «sooner than the rest» when a date is unknown', () => {
    expect(hardWordsReturn([now + 60_000, null], now)).toBe('later');
    expect(hardWordsReturn([], now)).toBe('later');
  });
});

describe('hardWordIds', () => {
  it('lists AGAIN before HARD and leaves the rest out', () => {
    expect(
      hardWordIds([
        { wordId: 1, rating: 'HARD' },
        { wordId: 2, rating: 'GOOD' },
        { wordId: 3, rating: 'AGAIN' },
      ]),
    ).toEqual([3, 1]);
  });
});
