import {
  buildGapFillAnswer,
  freeBankSlots,
  draftGapFill,
  gapFillCanCheck,
  readGapFillTask,
  readGapVerdicts,
  readRevealedGaps,
  restoreGapFill,
} from './wordBankGapFill';

// The projection content-service serves on /display, trimmed from a seeded exercise.
const SERVED = {
  sentences: [
    {
      id: 's1',
      tokens: [
        { kind: 'text', text: 'Bartek' },
        { kind: 'text', text: 'leser' },
        { kind: 'gap', gapKey: 's1#2', label: 'G1', before: '', after: '' },
        { kind: 'text', text: 'på' },
        { kind: 'text', text: 'nettet.' },
      ],
    },
    {
      id: 's2',
      tokens: [
        { kind: 'text', text: 'Anne' },
        { kind: 'text', text: 'finner' },
        { kind: 'gap', gapKey: 's2#2', label: '2', before: '', after: ',' },
        { kind: 'text', text: 'og' },
        { kind: 'gap', gapKey: 's2#4', label: 'G3', before: '', after: '.' },
      ],
      hint: 'Substantiv',
    },
  ],
  bank: ['retter', 'stillingsannonser', 'skrivefeil', 'førerkort'],
  settings: { allowReuse: false, showBankCount: true, input: 'bank' },
};

describe('readGapFillTask', () => {
  it('reads the served projection', () => {
    const task = readGapFillTask(SERVED);
    expect(task.gapKeys).toEqual(['s1#2', 's2#2', 's2#4']);
    expect(task.bank).toEqual(['retter', 'stillingsannonser', 'skrivefeil', 'førerkort']);
    expect(task.sentences[1].hint).toBe('Substantiv');
    expect(task.sentences[1].tokens[2]).toEqual({
      kind: 'gap',
      gapKey: 's2#2',
      label: '2',
      before: '',
      after: ',',
    });
    expect(task.allowReuse).toBe(false);
    expect(task.showBankCount).toBe(true);
  });

  it('has no bank in free-input mode', () => {
    expect(readGapFillTask({ ...SERVED, bank: null, settings: { input: 'free' } }).bank).toBeNull();
    expect(readGapFillTask({ ...SERVED, settings: { input: 'free' } }).bank).toBeNull();
  });

  it('drops tokens it cannot read and survives a non-document', () => {
    const task = readGapFillTask({
      sentences: [{ id: 's1', tokens: [{ kind: 'gap' }, { kind: 'weird' }, { kind: 'text', text: 'Hei' }] }],
    });
    expect(task.sentences[0].tokens).toEqual([{ kind: 'text', text: 'Hei' }]);
    expect(task.gapKeys).toEqual([]);
    expect(readGapFillTask(null).sentences).toEqual([]);
  });
});

describe('answer', () => {
  const keys = ['a', 'b'];

  it('sends one trimmed placement per filled gap', () => {
    expect(buildGapFillAnswer(keys, { a: ' retter ', b: '' })).toEqual({
      placements: [{ gapKey: 'a', word: 'retter' }],
    });
  });

  it('can be checked with gaps left empty, and again only once something has changed', () => {
    expect(gapFillCanCheck(keys, {}, null)).toBe(false);
    expect(gapFillCanCheck(keys, { a: '  ' }, null)).toBe(false);
    expect(gapFillCanCheck(keys, { a: 'x' }, null)).toBe(true);
    expect(gapFillCanCheck(keys, { a: 'x ' }, { a: 'x' })).toBe(false);
    expect(gapFillCanCheck(keys, { a: 'y' }, { a: 'x' })).toBe(true);
    expect(gapFillCanCheck(keys, { a: 'x', b: 'z' }, { a: 'x' })).toBe(true);
  });
});

describe('freeBankSlots', () => {
  it('spends one copy of a word per gap it fills', () => {
    expect(freeBankSlots(['en', 'to', 'en'], { a: 'en' }, false)).toEqual([false, true, true]);
    expect(freeBankSlots(['en', 'to', 'en'], { a: 'en', b: 'en' }, false)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('spends nothing when words may be reused', () => {
    expect(freeBankSlots(['en', 'to'], { a: 'en', b: 'to' }, true)).toEqual([true, true]);
  });
});

describe('server responses', () => {
  it('reads per-gap verdicts from the check details', () => {
    expect(
      readGapVerdicts({
        totalGaps: 2,
        correctGaps: 1,
        gaps: [
          { gapKey: 'a', correct: true, explanation: null },
          { gapKey: 'b', correct: false, explanation: 'Нужен глагол.' },
          { gapKey: 'c' },
        ],
      }),
    ).toEqual({
      a: { correct: true, explanation: null },
      b: { correct: false, explanation: 'Нужен глагол.' },
    });
    expect(readGapVerdicts(undefined)).toEqual({});
  });

  it('reads the revealed answers', () => {
    expect(
      readRevealedGaps({
        attemptId: 'x',
        templateCode: 'word_bank_gap_fill',
        answers: [
          { gapKey: 'a', label: 'G1', word: 'retter', why: 'Å rette — исправлять.' },
          { gapKey: 'b', label: '2', word: 'skrivefeil', why: null },
        ],
        attemptClosed: true,
      }),
    ).toEqual({
      a: { word: 'retter', why: 'Å rette — исправлять.' },
      b: { word: 'skrivefeil', why: null },
    });
  });
});

describe('restoreGapFill', () => {
  const task = { gapKeys: ['a', 'b', 'c'], bank: ['en', 'to', 'tre'], allowReuse: false };
  const row = {
    id: 'at-1',
    status: 'SCORED',
    templateCode: 'word_bank_gap_fill',
    score: 33,
    answersRevealed: false,
    submittedAt: '2026-10-11T12:00:00Z',
    submittedAnswer: { placements: [{ gapKey: 'a', word: 'en' }, { gapKey: 'b', word: 'tre' }, { gapKey: 'c', word: 'to' }] },
    validationDetails: { gaps: [{ gapKey: 'a', correct: true, explanation: null }, { gapKey: 'b', correct: false, explanation: 'Nei.' }, { gapKey: 'c', correct: false, explanation: null }] },
  };

  it('puts the last check back with its verdicts', () => {
    expect(restoreGapFill(row, task)).toEqual({
      attemptId: 'at-1',
      score: 33,
      passed: false,
      values: { a: 'en', b: 'tre', c: 'to' },
      verdicts: {
        a: { correct: true, explanation: null },
        b: { correct: false, explanation: 'Nei.' },
        c: { correct: false, explanation: null },
      },
      correct: 1,
      total: 3,
      savedAt: '2026-10-11T12:00:00Z',
    });
  });

  it('restores nothing worth not restoring', () => {
    expect(restoreGapFill({ ...row, score: 100 }, task)).toBeNull();
    expect(restoreGapFill({ ...row, answersRevealed: true }, task)).toBeNull();
    expect(restoreGapFill({ ...row, status: 'IN_PROGRESS' }, task)).toBeNull();
    expect(restoreGapFill({ ...row, templateCode: 'match_pairs' }, task)).toBeNull();
    expect(restoreGapFill(null, task)).toBeNull();
  });

  it('drops placements the exercise no longer allows', () => {
    const restored = restoreGapFill(
      { ...row, submittedAnswer: { placements: [{ gapKey: 'a', word: 'en' }, { gapKey: 'b', word: 'en' }, { gapKey: 'z', word: 'to' }, { gapKey: 'c', word: 'fire' }] } },
      task,
    );
    expect(restored?.values).toEqual({ a: 'en' });
  });
  it('marks a gap the check found empty', () => {
    const restored = restoreGapFill(
      { ...row, submittedAnswer: { placements: [{ gapKey: 'a', word: 'en' }] } },
      task,
    );
    expect(restored?.values).toEqual({ a: 'en' });
    expect(restored?.verdicts.b).toEqual({ correct: false, explanation: 'Nei.' });
  });

  it('lays the words kept on the phone over it, and leaves a right gap as it was', () => {
    const restored = restoreGapFill(row, task);
    expect(draftGapFill({ values: { a: 'to', b: 'to', c: '' } }, task, restored)).toEqual({ a: 'en', b: 'to' });
    expect(draftGapFill({ values: { b: 'tre' } }, task, null)).toEqual({ b: 'tre' });
    expect(draftGapFill({ values: { b: 'borte' } }, task, null)).toBeNull();
    expect(draftGapFill(null, task, null)).toBeNull();
  });
});
