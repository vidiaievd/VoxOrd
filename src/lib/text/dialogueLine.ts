import type { Inline } from './readerBlocks';

/**
 * A line of a dialogue lesson (platform plan 107): the words the server marks in it, placed on
 * the text the reader draws.
 */

/** A lesson word by offsets into the paragraph's Markdown, as the server gives it. */
export interface MarkedWord {
  start: number;
  end: number;
  vocabularyItemId: string;
}

/** A stretch of a line drawn one way. */
export interface LineSegment {
  text: string;
  /** Offset in the line's plain text. */
  start: number;
  bold: boolean;
  italic: boolean;
  /** The lesson word the stretch belongs to. */
  itemId: string | null;
}

const isSpace = (char: string | undefined) => char !== undefined && /\s/.test(char);
const MARKUP = /[*_]/g;

/**
 * Where each character of the line's text stands in the paragraph's Markdown.
 *
 * Matched from the end backwards: the line is the end of its paragraph, and what the reader left
 * out — the speaker's name with its stage direction — stands before it. Null when the text is not
 * the paragraph's end after all.
 */
function sourceOffsets(markdown: string, plain: string): number[] | null {
  const at: number[] = new Array(plain.length);
  let m = markdown.length - 1;
  for (let p = plain.length - 1; p >= 0; p--) {
    const char = plain[p];
    // Only markup and spaces are ever left out between two characters of the line.
    while (m >= 0 && markdown[m] !== char && !(isSpace(char) && isSpace(markdown[m]))) {
      if (!isSpace(markdown[m]) && markdown[m] !== '*' && markdown[m] !== '_') return null;
      m -= 1;
    }
    if (m < 0) return null;
    at[p] = m;
    m -= 1;
  }
  return at;
}

/**
 * The line cut where its emphasis and its lesson words begin and end. A word that cannot be
 * placed exactly is left unmarked — a missing underline, never a misplaced one.
 */
export function lineSegments(
  markdown: string,
  inlines: readonly Inline[],
  words: readonly MarkedWord[],
): LineSegment[] {
  const plain = inlines.map(inline => inline.text).join('');
  const owner: (string | null)[] = new Array(plain.length).fill(null);

  const source = words.length > 0 ? sourceOffsets(markdown, plain) : null;
  if (source) {
    for (const word of words) {
      const from = source.findIndex(at => at >= word.start && at < word.end);
      if (from === -1) continue;
      let to = from;
      while (to < source.length && source[to]! < word.end) to += 1;
      const written = markdown.slice(word.start, word.end).replace(MARKUP, '');
      if (plain.slice(from, to) !== written) continue;
      owner.fill(word.vocabularyItemId, from, to);
    }
  }

  const segments: LineSegment[] = [];
  let at = 0;
  for (const inline of inlines) {
    const end = at + inline.text.length;
    while (at < end) {
      const itemId = owner[at]!;
      let to = at + 1;
      while (to < end && owner[to] === itemId) to += 1;
      segments.push({
        text: plain.slice(at, to),
        start: at,
        bold: inline.bold === true,
        italic: inline.italic === true,
        itemId,
      });
      at = to;
    }
  }
  return segments;
}
