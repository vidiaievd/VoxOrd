import type { SessionBudget, SessionStep, SoundRefusal, StepEvent, TakeVerdict } from '../../api/soundSession';

/** `nb:kj` → `kj`. */
export const familyOf = (atomId: string): string => atomId.split(':')[1] ?? atomId;

/** A sound id as the web writes it in a pill: the same check the engine reads (`nb:` + key). */
export const isSoundAtomId = (v: string): boolean => /^[a-z]{2}:[a-z0-9_]+$/.test(v);

/** Warn only when the learner pays, the limit is measured and the rest is under the estimate. */
export function lowBudget(b: SessionBudget | null): b is SessionBudget {
  return (
    b !== null &&
    b.payer === 'learner' &&
    b.metered &&
    b.remainingCredits !== null &&
    b.estimatedCredits !== null &&
    b.remainingCredits < b.estimatedCredits
  );
}

/**
 * The day a spent pool renews, while it is still ahead: asking again before it only repeats the
 * refusal, so the screen names the day and offers no retry (platform plan 91, 1.8-143; the web's rule).
 */
export function spentUntil(refusal: SoundRefusal | null | undefined, now: Date = new Date()): Date | null {
  if (refusal?.code !== 'POOL_EMPTY' || !refusal.periodEnd) return null;
  const end = new Date(refusal.periodEnd);
  return end.getTime() > now.getTime() ? end : null;
}

/**
 * The renewal day in the interface language, for the end of a sentence: ru and uk abbreviate the year
 * with its own full stop («1 января 2027 г.»), and the sentence would end with two.
 */
export function renewalDate(date: Date, language: string): string {
  try {
    return date
      .toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' })
      .replace(/\.$/, '');
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export type PromptKey = 'sayWord' | 'sayLong' | 'sayPair' | 'sayPhrase';

/**
 * A pair says what is asked (platform plan 91, Ф4 / F2): a length pair judges the long word only, so
 * only it is asked; a toneme pair asks both, toneme 1 first.
 */
export const isLengthPair = (step: SessionStep): boolean =>
  step.phase === 'drill' && step.element.kind === 'pair' && step.element.judged.length === 1;

/** What the learner is asked to say, and the text to show. */
export function promptOf(step: SessionStep): { key: PromptKey; target: string } {
  if (step.phase === 'diagnostic') return { key: 'sayWord', target: step.word };
  const e = step.element;
  if (e.kind === 'word') return { key: 'sayWord', target: e.word };
  if (e.kind === 'pair') {
    return isLengthPair(step)
      ? { key: 'sayLong', target: e.words[0] }
      : { key: 'sayPair', target: e.words.join('  /  ') };
  }
  return { key: 'sayPhrase', target: e.text };
}

/**
 * The toneme is said in the carrier frame, every other sound as the word alone, a phrase is its own
 * line (platform plan 91, Ф5 / F1): the engine says which.
 */
export const isFramed = (step: SessionStep): boolean => step.framed;

/** A word or a pair said alone: the screen says so; a course line needs no such line. */
export const isSaidAlone = (step: SessionStep): boolean =>
  !step.framed && (step.phase === 'diagnostic' || step.element.kind !== 'phrase');

/** The two words of a toneme pair, toneme 1 first; null for anything else. */
export const tonePair = (step: SessionStep): [string, string] | null =>
  step.phase === 'drill' && step.element.kind === 'pair' && !isLengthPair(step) ? step.element.words : null;

/** The short word of a length pair, shown for comparison and never asked. */
export const shortWord = (step: SessionStep): string | null =>
  step.phase === 'drill' && step.element.kind === 'pair' && isLengthPair(step) ? step.element.words[1] : null;

/** Where speed is the lesson — length and toneme — «Slowly» is not offered. */
export const speedIsLesson = (step: SessionStep): boolean =>
  step.family === 'vowel_length' || step.family === 'tone';

/** The word of a pair being said now, to tell the learner which half is up. */
export const pairNow = (step: SessionStep): string | null =>
  step.phase === 'drill' && step.element.kind === 'pair' && !isLengthPair(step) ? step.say : null;

/**
 * The one word a take is judged on — what the verdict draws beside the word alone (platform plan 91,
 * П-24). A phrase has none: its line is heard as a whole.
 */
export function takeWord(step: SessionStep | null): string | null {
  if (step === null) return null;
  if (step.phase === 'diagnostic') return step.word;
  if (step.element.kind === 'phrase') return null;
  return step.say ?? (step.element.kind === 'word' ? step.element.word : null);
}

export type EventLine =
  | 'sound_failed'
  | 'sound_passed'
  | 'diagnostic_done'
  | 'element_passed'
  | 'side_passed';

const ORDER: readonly EventLine[] = [
  'sound_failed',
  'sound_passed',
  'diagnostic_done',
  'element_passed',
  'side_passed',
];

/** One line is enough: the strongest news first. */
export function eventLine(events: readonly StepEvent[]): EventLine | null {
  return ORDER.find(k => events.some(e => e.kind === k)) ?? null;
}

/**
 * The session left a word (platform plan 91): said beside the strongest news, so the learner knows
 * why the step moved on — `unmeasured` when it measured nothing twice in a row (1.8-123),
 * `unavailable` when it cannot be checked at all (`no_reference`, 1.8-125); null when none was left.
 */
export function wordSkipped(events: readonly StepEvent[]): 'unmeasured' | 'unavailable' | null {
  const skipped = events.filter(e => e.kind === 'element_skipped');
  if (skipped.length === 0) return null;
  return skipped.some(e => e.kind === 'element_skipped' && e.reason === 'no_reference')
    ? 'unavailable'
    : 'unmeasured';
}

/**
 * Which «why» line a take that measured nothing gets; null when measured, when the engine did not
 * say, or for a melody between the tonemes — its toneme line says it already.
 */
export type WhyLine = 'quiet' | 'unreadable' | 'not_heard' | 'not_heard_alone' | 'melody_unclear';

/**
 * A word said alone (platform plan 91, Ф5 / F1) has no phrase around it, so «not heard» speaks of the
 * word only (1.8-155).
 */
export function whyLine(verdict: TakeVerdict | null, framed = true): WhyLine | null {
  if (verdict === null || verdict.measured) return null;
  const r = verdict.unmeasured;
  if (r === 'not_heard') return framed ? 'not_heard' : 'not_heard_alone';
  return r === 'quiet' || r === 'unreadable' || r === 'melody_unclear' ? r : null;
}

/**
 * A melody between the tonemes that came without a toneme verdict says so by itself; with a toneme
 * verdict its toneme line already says it, and a second copy is not shown (platform plan 91, 1.8-128).
 */
export function betweenTonesLine(verdict: TakeVerdict | null, hasToneLine: boolean): boolean {
  return !hasToneLine && verdict !== null && !verdict.measured && verdict.unmeasured === 'between_tones';
}

/** The toneme verdicts the screen has words for; anything else is not shown. */
export const toneKeyOf = (
  verdict: string | undefined,
): 'like_reference' | 'other_tone' | 'unsure' | null =>
  verdict === 'like_reference' || verdict === 'other_tone' || verdict === 'unsure' ? verdict : null;
