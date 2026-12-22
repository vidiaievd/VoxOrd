/**
 * When a platform set's next word comes due, for «Наступне — …» on its page (platform plan 91,
 * 1.8-162, Г): today and tomorrow by the clock, a later day by its date.
 */
export type NextDue =
  | { kind: 'today'; time: string }
  | { kind: 'tomorrow'; time: string }
  | { kind: 'date'; at: Date };

const pad = (n: number) => String(n).padStart(2, '0');

export function nextDue(dueAt: number, now: number): NextDue {
  const due = new Date(dueAt);
  const time = `${pad(due.getHours())}:${pad(due.getMinutes())}`;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTomorrow = new Date(startOfToday);
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
  const startOfAfter = new Date(startOfTomorrow);
  startOfAfter.setDate(startOfAfter.getDate() + 1);
  if (dueAt < startOfTomorrow.getTime()) return { kind: 'today', time };
  if (dueAt < startOfAfter.getTime()) return { kind: 'tomorrow', time };
  return { kind: 'date', at: due };
}
