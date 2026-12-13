import { useCallback } from 'react';
import { Translations } from './types';
import { ru } from './ru';
import { uk } from './uk';
import { en } from './en';
import { isPluralForms, pickPlural } from './pluralize';
import { currentUiLanguage, useUiLanguage } from './uiLanguage';

export {
  UI_LANGUAGES,
  UI_LANGUAGE_ENDONYMS,
  currentUiLanguage,
  isUiLanguage,
  resolveUiLanguage,
  useUiLanguage,
} from './uiLanguage';
export type { UiLanguage, UiLanguagePref } from './uiLanguage';

const TRANSLATIONS: Record<string, Translations> = { ru, uk, en };

// Variable substitution: t('home.wordCount', { learned: 5, total: 10 })
function interpolate(
  str: string,
  vars?: Record<string, string | number>,
): string {
  if (!vars) return str;
  return Object.entries(vars).reduce(
    (acc, [key, val]) => acc.replace(`{${key}}`, String(val)),
    str,
  );
}

export function useTranslation() {
  const uiLanguage = useUiLanguage();
  // Stable for a language: `t` sits in the dependencies of effects that hand state up to a
  // parent (a body's footer button), and a new `t` per render would re-run them on every
  // render the parent's update caused — a render loop nothing on screen would show.
  const t = useCallback(
    (path: string, vars?: Record<string, string | number>) => translateIn(uiLanguage, path, vars),
    [uiLanguage],
  );
  return { t, language: uiLanguage };
}

/**
 * A string in the current UI language, outside React — for text handed to the system, such
 * as the fingerprint prompt, which is shown before any screen has rendered.
 */
/**
 * The name of an exercise template in the interface language, for an exercise its author left
 * untitled (plan 91, 1.8-72); `null` for a template this build does not know.
 */
export function templateName(code: string, uiLanguage: string = currentUiLanguage()): string | null {
  const names = (TRANSLATIONS[uiLanguage] ?? ru).templateName;
  return Object.prototype.hasOwnProperty.call(names, code) ? (names[code] ?? null) : null;
}

export function translate(path: string, vars?: Record<string, string | number>): string {
  return translateIn(currentUiLanguage(), path, vars);
}

/** A string in a named language — for pure functions handed `t`, and for their tests. */
export function translateIn(
  uiLanguage: string,
  path: string,
  vars?: Record<string, string | number>,
): string {
  const translations = TRANSLATIONS[uiLanguage] ?? ru;
  const keys = path.split('.');
  let value: any = translations;

  for (const key of keys) {
    value = value?.[key];
    if (value === undefined) {
      console.warn(`[i18n] Missing key: ${path} for language: ${uiLanguage}`);
      let fallback: any = ru;
      for (const k of keys) fallback = fallback?.[k];
      value = fallback;
      break;
    }
  }

  // A `{ one, few, many }` entry needs `vars.count` to pick the right
  // grammatical form before the usual `{count}` interpolation runs.
  if (isPluralForms(value)) {
    const count = Number(vars?.count ?? 0);
    value = pickPlural(count, value, uiLanguage);
  }

  return interpolate(value ?? path, vars);
}
