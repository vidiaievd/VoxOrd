import type { LessonTextSpan } from '../../api/lessons';
import { parseInlines, plainText, type Inline, type ReaderBlock } from './readerBlocks';

/** An author's note on a phrase or a piece of grammar, placed on one run of text. */
export interface SpanMark {
  span: LessonTextSpan;
  /** Offsets into the run's plain text. */
  start: number;
  end: number;
}

/**
 * Where each annotation of a paragraph stands among the runs the reader draws.
 *
 * The server anchors a span by offsets into the paragraph's Markdown; the reader draws
 * that Markdown cut into blocks with the marks left out. The phrase itself is looked for
 * instead: the n-th time it stands in the Markdown is the n-th time it is drawn. When the
 * two do not count alike, or the phrase runs across two blocks, the span is left out — a
 * missing mark, never a misplaced one.
 *
 * `vocab` spans are not placed: a word's card comes from the glossary.
 */
export function placeSpanMarks(
  markdown: string,
  blocks: readonly ReaderBlock[],
  spans: readonly LessonTextSpan[],
): Map<Inline[], SpanMark[]> {
  const out = new Map<Inline[], SpanMark[]>();
  const runs = runsOf(blocks).map(inlines => ({ inlines, text: plainText(inlines) }));

  for (const span of spans) {
    if (span.kind === 'vocab') continue;
    const inSource = occurrences(markdown, span.textSnapshot);
    const nth = inSource.filter(hit => hit.start < span.charStart).length;
    const shown = plainText(parseInlines(span.textSnapshot));
    const drawn = runs.flatMap(run =>
      occurrences(run.text, shown).map(hit => ({ ...hit, inlines: run.inlines })),
    );
    if (drawn.length !== inSource.length) continue;
    const hit = drawn[nth];
    if (!hit) continue;
    const marks = out.get(hit.inlines) ?? [];
    marks.push({ span, start: hit.start, end: hit.end });
    out.set(hit.inlines, marks);
  }
  return out;
}

/** Every run of text, in reading order. */
function runsOf(blocks: readonly ReaderBlock[]): Inline[][] {
  return blocks.flatMap(block => {
    switch (block.kind) {
      case 'text':
      case 'heading':
      case 'turn':
        return [block.inlines];
      case 'list':
        return block.items;
      case 'table':
        return [...(block.header ?? []), ...block.rows.flat()];
      case 'document':
        return runsOf(block.blocks);
      case 'image':
        return [];
    }
  });
}

/** Where `phrase` stands in `text`; a line break in one matches a space in the other. */
function occurrences(text: string, phrase: string): { start: number; end: number }[] {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const pattern = new RegExp(
    words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'),
    'g',
  );
  return Array.from(text.matchAll(pattern), match => ({
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
}
