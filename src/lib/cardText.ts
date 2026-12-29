/** What a flash card prints about a word beyond the word itself (platform plan 106, К2). */

const ARTICLES: Record<string, string> = { masculine: 'en', feminine: 'ei', neuter: 'et' };

export function isNorwegian(languageCode: string | undefined): boolean {
  return languageCode === 'no' || languageCode === 'nb';
}

/**
 * «en stilling» for a Norwegian noun of one word whose gender is known. Everything else —
 * another language, a phrase, no gender, an entry that already starts with its article —
 * stays as written.
 */
export function withArticle(word: {
  word: string;
  partOfSpeech: string | null;
  gender: string | null;
  languageCode?: string;
}): string {
  const text = word.word.trim();
  const article = word.gender ? ARTICLES[word.gender] : undefined;
  if (!article || word.partOfSpeech !== 'noun' || !isNorwegian(word.languageCode)) return text;
  return /\s/.test(text) ? text : `${article} ${text}`;
}

/**
 * The part of speech to print, or null. The local schema files pronouns, prepositions and the
 * like under `phrase` (`mapPartOfSpeech`), so a single word is not called a phrase.
 */
export function shownPartOfSpeech(word: {
  word: string;
  partOfSpeech: string | null;
}): string | null {
  if (!word.partOfSpeech) return null;
  if (word.partOfSpeech === 'phrase' && !/\s/.test(word.word.trim())) return null;
  return word.partOfSpeech;
}
