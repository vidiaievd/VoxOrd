/**
 * What of a dictionary entry is said aloud (platform plan 106, К1).
 *
 * An entry is written to be read: «passe på ...», «gjøre rent (i ...)», «en/ei bok». A voice
 * must get only the words — the ellipsis, what stands in brackets and every variant after a
 * slash but the first are left out.
 */

/** Gaps of a pattern: «…», «...», «..». One dot ends a sentence or an ordinal and stays. */
const ELLIPSIS = /…|\.{2,}/g;

/** Round and square brackets with what is inside; inner ones first, so nesting empties out. */
const BRACKETS = /\([^()]*\)|\[[^[\]]*\]/g;

/**
 * The text to hand to a voice, or `''` when nothing is left to say — the caller then offers no
 * sound at all.
 */
export function spokenText(entry: string): string {
  let text = entry;
  for (let previous = ''; previous !== text; ) {
    previous = text;
    text = text.replace(BRACKETS, ' ');
  }
  text = text
    // «han / hun» is two whole variants; «en/ei bok» is a variant of one word.
    .split(/\s+\/\s+/)[0]!
    .replace(/(\S+?)(?:\/\S+)+/g, '$1')
    .replace(ELLIPSIS, ' ')
    .replace(/\s+/g, ' ')
    // A mark left alone by a removed gap («Til lykke med ...!») goes back to its word.
    .replace(/ ([,.?!])/g, '$1')
    .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '')
    .trim();
  return /[\p{L}\p{N}]/u.test(text) ? text : '';
}
