import { lineSegments, type MarkedWord } from './dialogueLine';
import { readerBlocks } from './readerBlocks';

/** The segments of a one-line paragraph, with `texts` marked as lesson words. */
function cut(markdown: string, marks: [text: string, itemId: string][] = []) {
  const block = readerBlocks(markdown)[0]!;
  if (block.kind !== 'turn' && block.kind !== 'text') throw new Error('not a line');
  const words: MarkedWord[] = marks.map(([text, vocabularyItemId]) => {
    const start = markdown.indexOf(text);
    return { start, end: start + text.length, vocabularyItemId };
  });
  return lineSegments(markdown, block.inlines, words);
}

const marked = (segments: ReturnType<typeof cut>) =>
  segments.filter(s => s.itemId !== null).map(s => [s.text, s.itemId]);

describe('lineSegments', () => {
  it("places a word past the speaker's name, whichever way the name is written", () => {
    for (const name of ['**Sara:**', '**Sara**:', '**Sara (lavt):**']) {
      const segments = cut(`${name} Jeg tror du er helt utslitt.`, [['utslitt', 'w']]);
      expect(segments.map(s => s.text)).toEqual(['Jeg tror du er helt ', 'utslitt', '.']);
      expect(marked(segments)).toEqual([['utslitt', 'w']]);
      expect(segments[1]!.start).toBe(20);
    }
  });

  it('gives both pieces of a split phrase one item, and leaves what is between them plain', () => {
    const segments = cut('**Sara:** Du ser ganske trist ut.', [['ser', 'se-ut'], ['ut', 'se-ut']]);
    expect(segments.map(s => [s.text, s.itemId])).toEqual([
      ['Du ', null],
      ['ser', 'se-ut'],
      [' ganske trist ', null],
      ['ut', 'se-ut'],
      ['.', null],
    ]);
  });

  it('holds the place of a word among bold, italic and wrapped lines', () => {
    expect(
      marked(cut('**Ingrid:** Jeg **må** bare\n  *hvile*, ikke ta meg sammen.', [['ta meg sammen', 'w']])),
    ).toEqual([['ta meg sammen', 'w']]);
    // A mark laid over the bold's own asterisks still names the words inside.
    expect(marked(cut('**Ingrid:** Vi **har det travelt** nå.', [['**har det travelt**', 'w']]))).toEqual([
      ['har det travelt', 'w'],
    ]);
  });

  it('marks nothing rather than the wrong letters when a word cannot be placed', () => {
    const markdown = '**Sara:** Hei, mamma!';
    const block = readerBlocks(markdown)[0]!;
    const inlines = block.kind === 'turn' ? block.inlines : [];
    const inName: MarkedWord = { start: 2, end: 6, vocabularyItemId: 'w' };
    const acrossName: MarkedWord = { start: 4, end: 13, vocabularyItemId: 'w' };
    expect(marked(lineSegments(markdown, inlines, [inName, acrossName]))).toEqual([]);
    expect(marked(lineSegments('something else', inlines, [{ ...inName, start: 0 }]))).toEqual([]);
  });

  it('keeps the emphasis of a remark', () => {
    expect(cut('*Ingrid sover.*')).toEqual([
      { text: 'Ingrid sover.', start: 0, bold: false, italic: true, itemId: null },
    ]);
  });
});
