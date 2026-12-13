import { languageName, PICKER_LANGUAGES } from './languageNames';

// Copy of the web's ISO_LANGUAGE_CODES (ssz-platform-web features/profile/lib/iso-languages.ts).
// A language the learner picks on the web must have a name here: the phone's Hermes cannot
// name languages itself (platform plan 91, 1.8-126). Keep in step with the web's list.
const WEB_LANGUAGE_CODES = [
  'af', 'ar', 'az', 'be', 'bg', 'bn', 'bs', 'ca', 'cs', 'cy',
  'da', 'de', 'el', 'en', 'es', 'et', 'eu', 'fa', 'fi', 'fil',
  'fr', 'ga', 'gl', 'gu', 'he', 'hi', 'hr', 'hu', 'hy', 'id',
  'is', 'it', 'ja', 'ka', 'kk', 'km', 'kn', 'ko', 'lt', 'lv',
  'mk', 'ml', 'mn', 'mr', 'ms', 'mt', 'my', 'nb', 'nl', 'nn',
  'pa', 'pl', 'pt', 'ro', 'ru', 'si', 'sk', 'sl', 'sq', 'sr',
  'sv', 'sw', 'ta', 'te', 'th', 'tr', 'uk', 'ur', 'uz', 'vi',
  'zh', 'zu',
];

describe('languageNames', () => {
  const realIntl = Intl.DisplayNames;
  beforeAll(() => {
    // As on the phone: the runtime names nothing.
    (Intl as unknown as { DisplayNames: unknown }).DisplayNames = undefined;
  });
  afterAll(() => {
    (Intl as unknown as { DisplayNames: unknown }).DisplayNames = realIntl;
  });

  it.each(WEB_LANGUAGE_CODES)('names the web language %s in every interface language', (code) => {
    for (const ui of ['ru', 'uk', 'en']) {
      expect(languageName(code, ui)).not.toBe(code);
    }
    expect(PICKER_LANGUAGES).toContain(code);
  });

  it('keeps the likeliest languages first', () => {
    expect(PICKER_LANGUAGES.slice(0, 4)).toEqual(['uk', 'ru', 'en', 'nb']);
  });

  it('lists each language once', () => {
    expect(new Set(PICKER_LANGUAGES).size).toBe(PICKER_LANGUAGES.length);
  });

  it('shows an unknown code as is', () => {
    expect(languageName('xx', 'en')).toBe('xx');
  });
});
