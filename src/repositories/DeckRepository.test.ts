import { deckRepository } from './DeckRepository';

const mockExecute = jest.fn();

jest.mock('../db/database', () => ({
  getDatabase: () => ({ execute: mockExecute }),
}));

/**
 * 1.8-82: `getAll` did not select `languageCode`, so every deck on the phone had none — the
 * spelling phase said «in the language you are learning» and offered no `æ ø å`. The mock
 * answers only the columns the query names, as SQLite does.
 */
describe('deckRepository.getAll', () => {
  it('reads the deck language', async () => {
    mockExecute.mockImplementation(async (sql: string) => {
      const row: Record<string, unknown> = {
        id: 7,
        title: '1A',
        icon: 'book',
        level: 'B1',
        groupId: 1,
        sortOrder: 0,
        totalWords: 13,
        learnedWords: 0,
        newWords: 0,
        repeatWords: 13,
        isFavorite: 0,
        deckStatus: 'new',
      };
      if (/\bd\.languageCode\b/.test(sql)) row.languageCode = 'nb';
      return { rows: [row] };
    });

    const [deck] = await deckRepository.getAll();
    expect(deck.languageCode).toBe('nb');
  });
});
