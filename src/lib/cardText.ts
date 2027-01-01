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

/** The forms worth a line on a card, in the order a dictionary gives them. */
const SHOWN_FORMS: Record<string, readonly string[]> = {
  noun: ['definite_singular', 'plural', 'definite_plural'],
  verb: ['present', 'past', 'perfect'],
  adjective: ['neuter_form', 'plural', 'comparative', 'superlative'],
};

/**
 * The word's inflected forms to print. Only for nouns, verbs and adjectives: the lists give phrases
 * bare endings («r», «te») and other notes, which say nothing on their own.
 */
export function shownForms(word: {
  partOfSpeech: string | null;
  forms?: readonly { formType: string; form: string }[];
}): string[] {
  const wanted = SHOWN_FORMS[word.partOfSpeech ?? ''] ?? [];
  const found = wanted.flatMap(type => word.forms?.find(f => f.formType === type)?.form ?? []);
  return [...new Set(found)];
}

/** «en» of «en stilling», «å» of «å hente»: printed quieter than the word itself. */
export function splitLead(
  text: string,
  word: { partOfSpeech: string | null; languageCode?: string },
): { lead: string; rest: string } {
  const lead =
    isNorwegian(word.languageCode) && (word.partOfSpeech === 'noun' || word.partOfSpeech === 'verb')
      ? /^(en|ei|et|å)\s+(?=\S)/i.exec(text)?.[0]
      : undefined;
  return lead ? { lead: lead.trim(), rest: text.slice(lead.length) } : { lead: '', rest: text };
}

const MAX_WORD_SIZE = 42;
const MAX_LONG_SIZE = 32;
const MIN_WORD_SIZE = 14;
const ONE_LINE_SIZE = 28;

/**
 * The size at which the longest word of `text` still fits `width`, so that «forsikringsordning» is
 * never broken in the middle. One line while the whole text fits it at a fair size. The factors are
 * Inter Medium's average letter with some to spare.
 */
export function fitWordSize(text: string, width: number, fontScale = 1): number {
  const room = width / fontScale;
  const oneLine = room / (text.length * 0.52);
  if (oneLine >= ONE_LINE_SIZE) return Math.floor(Math.min(MAX_WORD_SIZE, oneLine));
  const longest = Math.max(1, ...text.split(/\s+/).map(w => w.length));
  return Math.floor(Math.max(MIN_WORD_SIZE, Math.min(MAX_LONG_SIZE, room / (longest * 0.57))));
}

/** The example cut around the word it is an example of, in any of its forms; null — not found. */
export function splitExample(
  sentence: string,
  word: { word: string; partOfSpeech: string | null; languageCode?: string; forms?: readonly { form: string }[] },
): { before: string; hit: string; after: string } | null {
  const base = splitLead(word.word.trim(), word).rest;
  const candidates = [...(word.forms ?? []).map(f => f.form.trim()), base]
    // Shorter ones are endings or little words, found in half the sentence.
    .filter(f => f.length >= 3)
    .sort((a, b) => b.length - a.length)
    .map(f => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (candidates.length === 0) return null;
  const match = new RegExp(`(^|[^\\p{L}])((?:${candidates.join('|')})\\p{L}{0,4})(?!\\p{L})`, 'iu').exec(sentence);
  if (!match) return null;
  const start = match.index + match[1]!.length;
  return { before: sentence.slice(0, start), hit: match[2]!, after: sentence.slice(start + match[2]!.length) };
}
