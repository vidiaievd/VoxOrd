/*
 * Language names for the questionnaire's pickers, in the interface languages. The phone's
 * runtime cannot be relied on to name languages (`Intl.DisplayNames` is missing on some Hermes
 * builds), so the languages a learner here is likely to name are listed by hand; a code outside
 * the list is named by the runtime when it can, else shown as is.
 */

type Names = { ru: string; uk: string; en: string };

const NAMES: Record<string, Names> = {
  uk: { ru: 'украинский', uk: 'українська', en: 'Ukrainian' },
  ru: { ru: 'русский', uk: 'російська', en: 'Russian' },
  en: { ru: 'английский', uk: 'англійська', en: 'English' },
  nb: { ru: 'норвежский (букмол)', uk: 'норвезька (букмол)', en: 'Norwegian (Bokmål)' },
  nn: { ru: 'норвежский (нюношк)', uk: 'норвезька (нюношк)', en: 'Norwegian (Nynorsk)' },
  sv: { ru: 'шведский', uk: 'шведська', en: 'Swedish' },
  da: { ru: 'датский', uk: 'данська', en: 'Danish' },
  fi: { ru: 'финский', uk: 'фінська', en: 'Finnish' },
  de: { ru: 'немецкий', uk: 'німецька', en: 'German' },
  fr: { ru: 'французский', uk: 'французька', en: 'French' },
  es: { ru: 'испанский', uk: 'іспанська', en: 'Spanish' },
  it: { ru: 'итальянский', uk: 'італійська', en: 'Italian' },
  pt: { ru: 'португальский', uk: 'португальська', en: 'Portuguese' },
  nl: { ru: 'нидерландский', uk: 'нідерландська', en: 'Dutch' },
  pl: { ru: 'польский', uk: 'польська', en: 'Polish' },
  cs: { ru: 'чешский', uk: 'чеська', en: 'Czech' },
  sk: { ru: 'словацкий', uk: 'словацька', en: 'Slovak' },
  be: { ru: 'белорусский', uk: 'білоруська', en: 'Belarusian' },
  lt: { ru: 'литовский', uk: 'литовська', en: 'Lithuanian' },
  lv: { ru: 'латышский', uk: 'латиська', en: 'Latvian' },
  et: { ru: 'эстонский', uk: 'естонська', en: 'Estonian' },
  ro: { ru: 'румынский', uk: 'румунська', en: 'Romanian' },
  bg: { ru: 'болгарский', uk: 'болгарська', en: 'Bulgarian' },
  hu: { ru: 'венгерский', uk: 'угорська', en: 'Hungarian' },
  el: { ru: 'греческий', uk: 'грецька', en: 'Greek' },
  ka: { ru: 'грузинский', uk: 'грузинська', en: 'Georgian' },
  hy: { ru: 'армянский', uk: 'вірменська', en: 'Armenian' },
  tr: { ru: 'турецкий', uk: 'турецька', en: 'Turkish' },
  ar: { ru: 'арабский', uk: 'арабська', en: 'Arabic' },
  fa: { ru: 'персидский', uk: 'перська', en: 'Persian' },
  ps: { ru: 'пушту', uk: 'пушту', en: 'Pashto' },
  ur: { ru: 'урду', uk: 'урду', en: 'Urdu' },
  so: { ru: 'сомали', uk: 'сомалі', en: 'Somali' },
  ti: { ru: 'тигринья', uk: 'тигринья', en: 'Tigrinya' },
  am: { ru: 'амхарский', uk: 'амхарська', en: 'Amharic' },
  hi: { ru: 'хинди', uk: 'гінді', en: 'Hindi' },
  zh: { ru: 'китайский', uk: 'китайська', en: 'Chinese' },
  ja: { ru: 'японский', uk: 'японська', en: 'Japanese' },
  ko: { ru: 'корейский', uk: 'корейська', en: 'Korean' },
  vi: { ru: 'вьетнамский', uk: 'вʼєтнамська', en: 'Vietnamese' },
  th: { ru: 'тайский', uk: 'тайська', en: 'Thai' },
  tl: { ru: 'тагальский', uk: 'тагальська', en: 'Tagalog' },
};

/** Languages the pickers offer, in this order (the likeliest first). */
export const PICKER_LANGUAGES: readonly string[] = Object.keys(NAMES);


export function languageName(code: string, uiLanguage: string): string {
  const known = NAMES[code];
  if (known) return known[uiLanguage as keyof Names] ?? known.en;
  try {
    const name = new Intl.DisplayNames([uiLanguage], { type: 'language' }).of(code);
    if (name) return name;
  } catch {
    // Not every runtime names languages.
  }
  return code;
}
