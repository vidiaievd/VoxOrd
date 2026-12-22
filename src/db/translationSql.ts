import { TABLE } from './types';

/**
 * The one translation row a word is drilled with (platform plan 91, 1.8-173).
 *
 * The learner's translation language first; without a row in it, any stored
 * translation — the oldest. A course word imported in another language holds
 * the same text under the asked-for and the material's own language
 * (`buildTranslations`), so «the oldest» is the material's text; a word the
 * learner typed keeps the translation typed first.
 *
 * Still an inner join, so a word with no translation at all stays out, and the
 * single `?` (the language) sits where the old `t.languageCode = ?` did — the
 * callers' parameter lists are unchanged.
 */
export function translationJoin(wordAlias = 'w', alias = 't'): string {
  return `JOIN ${TABLE.TRANSLATIONS} ${alias} ON ${alias}.id = (
         SELECT tp.id FROM ${TABLE.TRANSLATIONS} tp
         WHERE tp.wordId = ${wordAlias}.id
         ORDER BY (tp.languageCode = ?) DESC, tp.id ASC
         LIMIT 1)`;
}

/**
 * The same rule for an example sentence, as a LEFT JOIN — an example without a
 * translation still exists. Examples are imported under the material's own
 * language only (`buildExamples`), so without the fallback a learner reading
 * in another language would lose every one of them.
 */
export function exampleTranslationJoin(exampleAlias = 'e', alias = 'et'): string {
  return `LEFT JOIN ${TABLE.WORD_EXAMPLE_TRANSLATIONS} ${alias} ON ${alias}.id = (
         SELECT ep.id FROM ${TABLE.WORD_EXAMPLE_TRANSLATIONS} ep
         WHERE ep.exampleId = ${exampleAlias}.id
         ORDER BY (ep.languageCode = ?) DESC, ep.id ASC
         LIMIT 1)`;
}
