/**
 * The part-of-speech badge in the learner's language.
 *
 * Two spellings reach the phone: content-service's `PartOfSpeech` enum on vocabulary items
 * (`adjective`, `adverb` …) and the lesson glossary's short tags (`adj`, `adv`, `prep`, `conj`).
 * Both map to the same `vocabulary.pos*` strings. A value outside the known set (or a future
 * addition) falls back to the raw string rather than rendering blank.
 *
 * Before this the glossary and «add word» sheets printed the tag itself — «noun» in English
 * to every reader (plan 91, finding 1.8-58; the web fixed the same in 1.8-12).
 */
const POS_KEYS: Record<string, string> = {
  noun: 'vocabulary.posNoun',
  verb: 'vocabulary.posVerb',
  adjective: 'vocabulary.posAdjective',
  adj: 'vocabulary.posAdjective',
  adverb: 'vocabulary.posAdverb',
  adv: 'vocabulary.posAdverb',
  pronoun: 'vocabulary.posPronoun',
  preposition: 'vocabulary.posPreposition',
  prep: 'vocabulary.posPreposition',
  conjunction: 'vocabulary.posConjunction',
  conj: 'vocabulary.posConjunction',
  interjection: 'vocabulary.posInterjection',
  numeral: 'vocabulary.posNumeral',
  particle: 'vocabulary.posParticle',
  phrase: 'vocabulary.posPhrase',
  other: 'vocabulary.posOther',
};

export function partOfSpeechLabel(pos: string, t: (path: string) => string): string {
  const key = POS_KEYS[pos.toLowerCase()];
  return key ? t(key) : pos;
}
