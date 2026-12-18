/*
 * A word as written, cut into its syllables (plan 91, Ф4 / F3b) — the server's `syllableLabels`
 * (`ai-service/.../toneme-syllables.ts`) for every syllable, not only the stressed one and the next.
 * Keep the two in step. Spelling decides only the cut: a run of consonants between two vowels gives
 * its last letter (or an onset cluster) to the next syllable (*jen·te*, *ka·ker*, *gut·ten*). The
 * count comes from the sounds of the word alone (`syllable` of the last sound + 1); when the spelling has
 * another number of vowel groups, nothing is guessed and the word stays whole.
 */

const VOWELS = new Set([...'aeiouyæøå']);
/** Two vowel letters that make one syllable in Norwegian spelling. */
const DIPHTHONGS = new Set(['ei', 'ai', 'au', 'øy', 'oy', 'ui', 'oi']);
/** Consonant letters that open a syllable together. */
const ONSETS = ['skj', 'kj', 'sj', 'gj', 'hj', 'hv', 'tj'];

export function syllablesOfWord(word: string, count: number): string[] | null {
  if (count < 2) return null;
  const letters = [...word.toLowerCase()];
  const nuclei: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < letters.length; ) {
    if (!VOWELS.has(letters[i]!)) {
      i += 1;
      continue;
    }
    const pair = letters[i]! + (letters[i + 1] ?? '');
    const end = DIPHTHONGS.has(pair) ? i + 2 : i + 1;
    nuclei.push({ start: i, end });
    i = end;
  }
  if (nuclei.length !== count) return null;
  const starts = nuclei.map((nucleus, k) => {
    if (k === 0) return 0;
    const from = nuclei[k - 1]!.end;
    const cluster = letters.slice(from, nucleus.start).join('');
    if (cluster.length <= 1) return from;
    const onset = ONSETS.find((o) => cluster.endsWith(o) && o.length < cluster.length);
    return nucleus.start - (onset?.length ?? 1);
  });
  const original = [...word];
  return starts.map((from, k) => original.slice(from, starts[k + 1] ?? original.length).join(''));
}

/** How many syllables the sounds of a word alone have; null when any sound lacks its syllable. */
export function syllableCount(sounds: ReadonlyArray<{ syllable?: number }> | null): number | null {
  if (sounds === null || sounds.length === 0 || sounds.some((s) => s.syllable === undefined))
    return null;
  return Math.max(...sounds.map((s) => s.syllable!)) + 1;
}
