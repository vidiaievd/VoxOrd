import type { SessionStep } from '../../api/soundSession';
import {
  eventLine,
  whyLine,
  betweenTonesLine,
  wordSkipped,
  familyOf,
  isFramed,
  isSoundAtomId,
  lowBudget,
  pairNow,
  isLengthPair,
  isSaidAlone,
  promptOf,
  renewalDate,
  shortWord,
  speedIsLesson,
  spentUntil,
  tonePair,
  toneKeyOf,
} from './soundSessionLogic';

const drill = (element: Extract<SessionStep, { phase: 'drill' }>['element'], say: string | null = null): SessionStep => ({
  phase: 'drill',
  atomId: 'nb:kj',
  family: 'kj',
  elementIndex: 0,
  element,
  say,
  sentence: 'Nå sier jeg x igjen.',
  framed: element.kind !== 'phrase',
  fails: 0,
});

describe('soundSessionLogic', () => {
  it('a spent pool is "until" only while its renewal day is ahead (1.8-143)', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const r = (code: string, periodEnd?: string | null) => ({ status: 422, code, retryAfterMs: null, takeIndex: null, periodEnd });
    expect(spentUntil(r('POOL_EMPTY', '2027-01-01T00:00:00.000Z'), now)?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(spentUntil(r('POOL_EMPTY', '2026-12-01T00:00:00.000Z'), now)).toBeNull();
    expect(spentUntil(r('POOL_EMPTY'), now)).toBeNull();
    expect(spentUntil(r('POOL_EMPTY', null), now)).toBeNull();
    expect(spentUntil(r('SESSION_LIMIT', '2027-01-01T00:00:00.000Z'), now)).toBeNull();
    expect(spentUntil(null, now)).toBeNull();
  });

  it('writes the renewal day in the interface language', () => {
    expect(renewalDate(new Date('2027-01-01T12:00:00Z'), 'en')).toMatch(/January/);
    expect(renewalDate(new Date('2027-01-01T12:00:00Z'), 'ru')).toMatch(/января/);
    // the sentence brings its own full stop: the date must not end with one
    for (const l of ['ru', 'uk', 'en']) expect(renewalDate(new Date('2027-01-01T12:00:00Z'), l)).not.toMatch(/\.$/);
  });

  it('names the family and checks the id', () => {
    expect(familyOf('nb:kj')).toBe('kj');
    expect(isSoundAtomId('nb:kj')).toBe(true);
    expect(isSoundAtomId('nb:kj; drop')).toBe(false);
  });

  it('warns only a metered learner whose rest is under the estimate', () => {
    const base = { payer: 'learner', metered: true, remainingCredits: 10, estimatedCredits: 35 } as const;
    expect(lowBudget(base)).toBe(true);
    expect(lowBudget({ ...base, remainingCredits: 40 })).toBe(false);
    expect(lowBudget({ ...base, payer: 'school' })).toBe(false);
    expect(lowBudget({ ...base, metered: false })).toBe(false);
    expect(lowBudget({ ...base, remainingCredits: null })).toBe(false);
    expect(lowBudget(null)).toBe(false);
  });

  it('asks for a word, a pair or a phrase', () => {
    expect(promptOf(drill({ kind: 'word', word: 'kyss' }))).toEqual({ key: 'sayWord', target: 'kyss' });
    expect(promptOf(drill({ kind: 'pair', words: ['a', 'b'], judged: [] }, 'a'))).toEqual({ key: 'sayPair', target: 'a  /  b' });
    expect(promptOf(drill({ kind: 'phrase', text: 'Hei' }))).toEqual({ key: 'sayPhrase', target: 'Hei' });
    expect(
      promptOf({ phase: 'diagnostic', atomId: 'nb:y', family: 'y', index: 0, total: 8, word: 'by', sentence: 's', framed: true }),
    ).toEqual({ key: 'sayWord', target: 'by' });
  });

  it('asks a length pair for its long word only, a toneme pair for both (F2)', () => {
    const length = drill({ kind: 'pair', words: ['tak', 'takk'], judged: [0] }, 'tak');
    const tone = drill({ kind: 'pair', words: ['fisken', 'fiske'], judged: [0, 1] }, 'fisken');
    expect(isLengthPair(length)).toBe(true);
    expect(promptOf(length)).toEqual({ key: 'sayLong', target: 'tak' });
    expect(shortWord(length)).toBe('takk');
    expect(tonePair(length)).toBeNull();
    expect(pairNow(length)).toBeNull();
    expect(isLengthPair(tone)).toBe(false);
    expect(tonePair(tone)).toEqual(['fisken', 'fiske']);
    expect(shortWord(tone)).toBeNull();
    expect(pairNow(tone)).toBe('fisken');
  });

  it('says a word alone from the engine\'s `framed`, and offers «Slowly» except where speed is the lesson (F1, F3б)', () => {
    const alone = { ...drill({ kind: 'word', word: 'kino' }, 'kino'), framed: false };
    expect(isFramed(alone)).toBe(false);
    expect(isSaidAlone(alone)).toBe(true);
    expect(isSaidAlone(drill({ kind: 'phrase', text: 'x' }))).toBe(false);
    expect(isSaidAlone(drill({ kind: 'word', word: 'x' }, 'x'))).toBe(false);
    expect(speedIsLesson({ ...alone, family: 'vowel_length' })).toBe(true);
    expect(speedIsLesson({ ...alone, family: 'tone' })).toBe(true);
    expect(speedIsLesson(alone)).toBe(false);
  });

  it('«not heard» speaks of the word, not a phrase, when the word was said alone (1.8-155)', () => {
    const v = { measured: false, passed: null, key: null, unmeasured: 'not_heard' } as const;
    expect(whyLine(v)).toBe('not_heard');
    expect(whyLine(v, true)).toBe('not_heard');
    expect(whyLine(v, false)).toBe('not_heard_alone');
    expect(whyLine({ ...v, unmeasured: 'quiet' }, false)).toBe('quiet');
    expect(whyLine({ measured: true, passed: true, key: null, unmeasured: null }, false)).toBeNull();
  });

  it('frames words and pairs, not phrases; knows which half of a pair is up', () => {
    expect(isFramed(drill({ kind: 'word', word: 'x' }))).toBe(true);
    expect(isFramed(drill({ kind: 'phrase', text: 'x' }))).toBe(false);
    expect(pairNow(drill({ kind: 'pair', words: ['a', 'b'], judged: [] }, 'b'))).toBe('b');
    expect(pairNow(drill({ kind: 'word', word: 'x' }, 'x'))).toBeNull();
  });

  it('picks the strongest news', () => {
    expect(eventLine([])).toBeNull();
    expect(
      eventLine([
        { kind: 'element_passed', atomId: 'a' },
        { kind: 'sound_failed', atomId: 'a' },
      ]),
    ).toBe('sound_failed');
    expect(eventLine([{ kind: 'retry', atomId: 'a' }])).toBeNull();
  });

  it('says when a word was left, and why a take measured nothing (1.8-123)', () => {
    expect(wordSkipped([{ kind: 'element_skipped', atomId: 'a', reason: null }])).toBe('unmeasured');
    expect(wordSkipped([{ kind: 'retry', atomId: 'a' }])).toBeNull();
    // A word with no reference to check against (1.8-125) is said as such.
    expect(wordSkipped([{ kind: 'element_skipped', atomId: 'a', reason: 'no_reference' }])).toBe('unavailable');
    const unmeasured = (u: string | null) =>
      ({ measured: false, passed: null, key: null, unmeasured: u } as never);
    expect(whyLine(unmeasured('quiet'))).toBe('quiet');
    expect(whyLine(unmeasured('between_tones'))).toBeNull();
    expect(whyLine(unmeasured(null))).toBeNull();
    expect(whyLine({ measured: true, passed: true, key: null, unmeasured: null })).toBeNull();
    expect(whyLine(null)).toBeNull();
  });

  it('says a melody between the tonemes once: only when no toneme line says it (1.8-128)', () => {
    const unmeasured = (u: string | null) =>
      ({ measured: false, passed: null, key: null, unmeasured: u } as never);
    expect(betweenTonesLine(unmeasured('between_tones'), true)).toBe(false);
    expect(betweenTonesLine(unmeasured('between_tones'), false)).toBe(true);
    expect(betweenTonesLine(unmeasured('quiet'), false)).toBe(false);
    expect(betweenTonesLine(null, false)).toBe(false);
  });

  it('keeps only the toneme verdicts it has words for', () => {
    expect(toneKeyOf('other_tone')).toBe('other_tone');
    expect(toneKeyOf('weird')).toBeNull();
    expect(toneKeyOf(undefined)).toBeNull();
  });
});
