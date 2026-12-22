import type { SrsCard, SrsCardState } from '../api/srs';
import {
  buildReviewSet,
  cardIdForWord,
  decksOf,
  isGraded,
  newCardWordIds,
  padNeeded,
  pickDeck,
  pickSessionWords,
  planPhases,
  resolveDueWords,
  REVIEW_SESSION_SIZE,
  setKey,
  type CourseDueWord,
  type LinkedWordRow,
} from './courseReviewSet';

function card(over: Partial<SrsCard> & { id: string; contentId: string }): SrsCard {
  return {
    userId: 'u1',
    contentType: 'VOCABULARY_WORD',
    state: 'REVIEW' as SrsCardState,
    dueAt: '2026-07-27T00:00:00.000Z',
    stability: 1,
    difficulty: 5,
    scheduledDays: 1,
    reps: 1,
    lapses: 0,
    lastReviewedAt: null,
    createdAt: '2026-07-01T00:00:00.000Z',
    updatedAt: '2026-07-01T00:00:00.000Z',
    predicted: [],
    front: {
      word: 'danse',
      partOfSpeech: null,
      ipaTranscription: null,
      audioMediaId: null,
      listId: 'list-1',
    },
    back: null,
    ...over,
  };
}

function row(
  wordId: number,
  platformItemId: string,
  deckId = 10,
  deckListId: string | null = `list-of-${deckId}`,
  deckLanguage = 'nb',
): LinkedWordRow {
  return { wordId, deckId, platformItemId, deckListId, deckLanguage };
}

function dueWord(wordId: number, deckId = 10, languageCode = 'nb'): CourseDueWord {
  return {
    cardId: `c${wordId}`,
    wordId,
    deckId,
    languageCode,
    state: 'REVIEW',
    word: `w${wordId}`,
  };
}

describe('resolveDueWords', () => {
  it('matches a card to the local row through platformItemId', () => {
    const { resolved, unresolvedCardIds } = resolveDueWords(
      [card({ id: 'c1', contentId: 'item-1' })],
      [row(5, 'item-1', 42)],
    );

    expect(unresolvedCardIds).toEqual([]);
    expect(resolved).toEqual([
      { cardId: 'c1', wordId: 5, deckId: 42, languageCode: 'nb', state: 'REVIEW', word: 'danse' },
    ]);
  });

  it('keeps the server order and every deck — no grouping by deck (1.8-162, А)', () => {
    const { resolved } = resolveDueWords(
      [
        card({ id: 'c1', contentId: 'a' }),
        card({ id: 'c2', contentId: 'b' }),
        card({ id: 'c3', contentId: 'c' }),
      ],
      [row(1, 'a', 10), row(2, 'b', 20), row(3, 'c', 10)],
    );
    expect(resolved.map(w => [w.cardId, w.deckId])).toEqual([
      ['c1', 10],
      ['c2', 20],
      ['c3', 10],
    ]);
  });

  it('takes a word linked to two decks once, under its card\'s own list', () => {
    const rows = [
      row(7, 'item-7', 3, 'personal:nb'),
      row(7, 'item-7', 9, 'list-1A'),
    ];
    const { resolved } = resolveDueWords(
      [
        card({
          id: 'c7',
          contentId: 'item-7',
          front: { word: 'smidig', partOfSpeech: null, ipaTranscription: null, audioMediaId: null, listId: 'list-1A' },
        }),
      ],
      rows,
    );
    expect(resolved).toHaveLength(1);
    expect(resolved[0].deckId).toBe(9);
  });

  it('without the list (offline copy) puts a course deck before «My words», whatever the row order', () => {
    const offlineCard = card({ id: 'c7', contentId: 'item-7', front: null });
    for (const rows of [
      [row(7, 'item-7', 3, 'personal:nb'), row(7, 'item-7', 9, 'list-1A')],
      [row(7, 'item-7', 9, 'list-1A'), row(7, 'item-7', 3, 'personal:nb')],
    ]) {
      expect(resolveDueWords([offlineCard], rows).resolved[0].deckId).toBe(9);
    }
  });

  it('a word only in «My words» stays there', () => {
    const { resolved } = resolveDueWords(
      [card({ id: 'c7', contentId: 'item-7', front: null })],
      [row(7, 'item-7', 3, 'personal:nb')],
    );
    expect(resolved[0].deckId).toBe(3);
  });

  it('never drills one local word twice for two cards', () => {
    const { resolved } = resolveDueWords(
      [card({ id: 'c1', contentId: 'item-1' }), card({ id: 'c2', contentId: 'item-1' })],
      [row(5, 'item-1')],
    );
    expect(resolved.map(w => w.cardId)).toEqual(['c1']);
  });

  it('reports cards with no local word and the lists they belong to', () => {
    const result = resolveDueWords(
      [
        card({ id: 'c1', contentId: 'missing-1' }),
        card({ id: 'c2', contentId: 'missing-2' }),
        card({
          id: 'c3',
          contentId: 'missing-3',
          front: { word: 'x', partOfSpeech: null, ipaTranscription: null, audioMediaId: null, listId: 'list-2' },
        }),
      ],
      [],
    );
    expect(result.unresolvedCardIds).toEqual(['c1', 'c2', 'c3']);
    expect(result.unresolvedListIds).toEqual(['list-1', 'list-2']);
    expect(result.unresolvedCountByList).toEqual({ 'list-1': 2, 'list-2': 1 });
  });

  it('leaves out a card with neither a local word nor content', () => {
    const result = resolveDueWords([card({ id: 'c1', contentId: 'x', front: null })], []);
    expect(result.resolved).toEqual([]);
    expect(result.unresolvedCardIds).toEqual([]);
  });

  it('ignores exercise cards', () => {
    const result = resolveDueWords(
      [card({ id: 'e1', contentId: 'item-1', contentType: 'EXERCISE' })],
      [row(5, 'item-1')],
    );
    expect(result.resolved).toEqual([]);
  });

  it('with onlyDeckId takes only that deck\'s words, drilled under it, and calls nothing else missing', () => {
    const result = resolveDueWords(
      [
        card({ id: 'c1', contentId: 'a' }),
        card({ id: 'c2', contentId: 'b' }),
        card({ id: 'c3', contentId: 'nowhere' }),
      ],
      [row(1, 'a', 10, 'list-1'), row(1, 'a', 3, 'personal:nb'), row(2, 'b', 20)],
      { onlyDeckId: 3 },
    );
    expect(result.resolved.map(w => [w.cardId, w.deckId])).toEqual([['c1', 3]]);
    expect(result.unresolvedCardIds).toEqual([]);
  });
});

describe('pickDeck', () => {
  it('prefers the card\'s list, then course decks by id, then «My words»', () => {
    const rows = [row(1, 'a', 8, 'personal:nb'), row(1, 'a', 5, 'l5'), row(1, 'a', 2, 'l2')];
    expect(pickDeck(rows, 'l5').deckId).toBe(5);
    expect(pickDeck(rows, 'unknown').deckId).toBe(2);
    expect(pickDeck(rows).deckId).toBe(2);
  });
});

describe('pickSessionWords', () => {
  it('takes the queue in order up to the session size', () => {
    const words = Array.from({ length: 30 }, (_, i) => dueWord(i + 1, (i % 3) + 1));
    const chosen = pickSessionWords(words);
    expect(chosen).toHaveLength(REVIEW_SESSION_SIZE);
    expect(chosen.map(w => w.wordId)).toEqual(words.slice(0, 20).map(w => w.wordId));
  });

  it('keeps the first word\'s language; the rest waits for the next round', () => {
    const chosen = pickSessionWords([dueWord(1, 1, 'nb'), dueWord(2, 2, 'en'), dueWord(3, 3, 'nb')]);
    expect(chosen.map(w => w.wordId)).toEqual([1, 3]);
  });

  it('is empty for an empty queue', () => {
    expect(pickSessionWords([])).toEqual([]);
  });
});

describe('decksOf', () => {
  it('lists each deck once in first-seen order', () => {
    expect(decksOf([dueWord(1, 20), dueWord(2, 10), dueWord(3, 20)])).toEqual([20, 10]);
  });
});

describe('padNeeded', () => {
  it('asks for enough to reach four', () => {
    expect(padNeeded(1)).toBe(3);
    expect(padNeeded(4)).toBe(0);
    expect(padNeeded(9)).toBe(0);
  });
});

describe('buildReviewSet', () => {
  it('pads a small set from the set\'s decks, each pad with its own deck', () => {
    const set = buildReviewSet(
      [dueWord(1, 10), dueWord(2, 20)],
      [
        { wordId: 3, deckId: 20 },
        { wordId: 4, deckId: 10 },
        { wordId: 5, deckId: 10 },
      ],
    );
    expect(set.wordIds).toEqual([1, 2, 3, 4]);
    expect(set.padWordIds).toEqual([3, 4]);
    expect(set.wordDecks).toEqual([
      { wordId: 1, deckId: 10 },
      { wordId: 2, deckId: 20 },
      { wordId: 3, deckId: 20 },
      { wordId: 4, deckId: 10 },
    ]);
    expect(set.languageCode).toBe('nb');
  });

  it('never pads with a due word or the same word twice', () => {
    const set = buildReviewSet(
      [dueWord(1)],
      [
        { wordId: 1, deckId: 10 },
        { wordId: 2, deckId: 10 },
        { wordId: 2, deckId: 20 },
        { wordId: 3, deckId: 10 },
      ],
    );
    expect(set.padWordIds).toEqual([2, 3]);
  });

  it('takes no padding once the set is big enough', () => {
    const due = [1, 2, 3, 4].map(id => dueWord(id));
    expect(buildReviewSet(due, [{ wordId: 9, deckId: 10 }]).padWordIds).toEqual([]);
  });
});

describe('planPhases', () => {
  const setOf = (due: CourseDueWord[], pads: number[] = []) =>
    buildReviewSet(due, pads.map(wordId => ({ wordId, deckId: 10 })));

  it('runs every mode on a set of four', () => {
    expect(planPhases(setOf([1, 2, 3, 4].map(id => dueWord(id))), [])).toEqual([
      'listening',
      'quiz',
      'spelling',
    ]);
  });

  it('previews NEW cards first', () => {
    expect(planPhases(setOf([1, 2, 3, 4].map(id => dueWord(id))), [1])[0]).toBe('preview');
  });

  it('keeps only spelling when even padding cannot reach four', () => {
    expect(planPhases(setOf([dueWord(1)], [2]), [])).toEqual(['spelling']);
  });

  it('plans nothing for an empty set', () => {
    expect(planPhases(setOf([]), [])).toEqual([]);
  });
});

describe('grading helpers', () => {
  const set = buildReviewSet(
    [dueWord(1), { ...dueWord(2), state: 'NEW' }],
    [
      { wordId: 8, deckId: 10 },
      { wordId: 9, deckId: 10 },
    ],
  );

  it('grades due words only', () => {
    expect(isGraded(set, 1)).toBe(true);
    expect(isGraded(set, 8)).toBe(false);
  });

  it('finds the card of a graded word, none for padding', () => {
    expect(cardIdForWord(set, 2)).toBe('c2');
    expect(cardIdForWord(set, 9)).toBeNull();
  });

  it('previews NEW cards', () => {
    expect(newCardWordIds(set)).toEqual([2]);
  });

  it('keys the set by its words and decks', () => {
    expect(setKey(set)).toBe('1:10,2:10,8:10,9:10');
  });
});
