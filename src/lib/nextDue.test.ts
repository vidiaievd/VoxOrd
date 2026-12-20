import { nextDue } from './nextDue';

describe('nextDue', () => {
  // 20 Dec 2026, 14:00 local time.
  const now = new Date(2026, 11, 20, 14, 0).getTime();

  it('says the time today', () => {
    expect(nextDue(new Date(2026, 11, 20, 18, 5).getTime(), now)).toEqual({
      kind: 'today',
      time: '18:05',
    });
  });

  it('says tomorrow with the time', () => {
    expect(nextDue(new Date(2026, 11, 21, 9, 30).getTime(), now)).toEqual({
      kind: 'tomorrow',
      time: '09:30',
    });
  });

  it('names a later day by its date', () => {
    const at = new Date(2026, 11, 23, 9, 0);
    expect(nextDue(at.getTime(), now)).toEqual({ kind: 'date', at });
  });
});
