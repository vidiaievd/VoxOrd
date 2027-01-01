import type { LessonTextSpan } from '../../api/lessons';
import { readerBlocks, plainText } from './readerBlocks';
import { placeSpanMarks } from './spanMarks';

function span(markdown: string, phrase: string, from = 0, kind: LessonTextSpan['kind'] = 'chunk') {
  const charStart = markdown.indexOf(phrase, from);
  return {
    id: `${phrase}:${charStart}`,
    paragraphIndex: 0,
    charStart,
    charEnd: charStart + phrase.length,
    kind,
    refId: null,
    textSnapshot: phrase,
    note: 'note',
  };
}

function place(markdown: string, spans: LessonTextSpan[]) {
  const placed = placeSpanMarks(markdown, readerBlocks(markdown), spans);
  return [...placed].flatMap(([inlines, marks]) =>
    marks.map(mark => [plainText(inlines), mark.start, plainText(inlines).slice(mark.start, mark.end)]),
  );
}

describe('placeSpanMarks', () => {
  it('places a phrase in a dialogue turn, past the markup before it', () => {
    const markdown = '**Erik:** Jeg tar te i stedet for kaffe.';
    expect(place(markdown, [span(markdown, 'i stedet for')])).toEqual([
      ['Jeg tar te i stedet for kaffe.', 11, 'i stedet for'],
    ]);
  });

  it('marks the occurrence the author chose, not the first', () => {
    const markdown = '- **Ja**, det går.\n- Nei, det går ikke.';
    expect(place(markdown, [span(markdown, 'det går', 15)])).toEqual([
      ['Nei, det går ikke.', 5, 'det går'],
    ]);
  });

  it('finds a phrase the author wrapped onto a second line', () => {
    const markdown = 'Han sier at den er god, men at han\nhar noen feil.';
    expect(place(markdown, [span(markdown, 'at han\nhar', 0, 'grammar')])).toHaveLength(1);
  });

  it('leaves out what it cannot place for certain', () => {
    // The speaker's name is not a run of text, so the two counts differ.
    const speaker = '**Anne:** Hei, Anne her.';
    expect(place(speaker, [span(speaker, 'Anne', 12)])).toEqual([]);
    const across = '- en to\n- tre';
    expect(place(across, [{ ...span('en to tre', 'to tre'), charStart: 5 }])).toEqual([]);
  });

  it('does not place word spans', () => {
    expect(place('En jobb.', [span('En jobb.', 'jobb', 0, 'vocab')])).toEqual([]);
  });
});
