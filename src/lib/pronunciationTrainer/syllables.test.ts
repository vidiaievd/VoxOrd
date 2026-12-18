
import { syllableCount, syllablesOfWord } from './syllables';

describe('syllablesOfWord (plan 91, Ф4 / F3b)', () => {
  it.each([
    ['jente', 2, ['jen', 'te']],
    ['kaker', 2, ['ka', 'ker']],
    ['gutten', 2, ['gut', 'ten']],
    ['kjøpesenter', 4, ['kjø', 'pe', 'sen', 'ter']],
    ['Kjæreste', 3, ['Kjæ', 'res', 'te']],
  ])('cuts %s into %i syllables', (word, count, out) => {
    expect(syllablesOfWord(word, count)).toEqual(out);
  });

  it('leaves a word whole when the spelling disagrees with the sounds, or has one syllable', () => {
    expect(syllablesOfWord('hus', 1)).toBeNull();
    expect(syllablesOfWord('jente', 3)).toBeNull();
  });

  it('counts the syllables of a clip, and none for a clip kept before the field', () => {
    expect(syllableCount([{ syllable: 0 }, { syllable: 0 }, { syllable: 1 }])).toBe(2);
    expect(syllableCount([{ syllable: 0 }, {}])).toBeNull();
    expect(syllableCount(null)).toBeNull();
  });
});
