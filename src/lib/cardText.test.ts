import { fitWordSize, shownForms, shownPartOfSpeech, splitExample, splitLead, withArticle } from './cardText';

const noun = { word: 'stilling', partOfSpeech: 'noun', gender: 'masculine', languageCode: 'no' };

describe('withArticle', () => {
  it('puts en / ei / et before a Norwegian noun', () => {
    expect(withArticle(noun)).toBe('en stilling');
    expect(withArticle({ ...noun, word: 'bok', gender: 'feminine', languageCode: 'nb' })).toBe('ei bok');
    expect(withArticle({ ...noun, word: 'hus', gender: 'neuter' })).toBe('et hus');
  });

  it('leaves the word alone without a gender, for a phrase and in another language', () => {
    expect(withArticle({ ...noun, gender: null })).toBe('stilling');
    expect(withArticle({ ...noun, word: 'en stilling' })).toBe('en stilling');
    expect(withArticle({ ...noun, partOfSpeech: 'verb' })).toBe('stilling');
    expect(withArticle({ ...noun, languageCode: 'en' })).toBe('stilling');
  });
});

describe('shownPartOfSpeech', () => {
  it('calls a phrase only what has more than one word', () => {
    expect(shownPartOfSpeech({ word: 'han', partOfSpeech: 'phrase' })).toBeNull();
    expect(shownPartOfSpeech({ word: 'passe på', partOfSpeech: 'phrase' })).toBe('phrase');
    expect(shownPartOfSpeech(noun)).toBe('noun');
  });
});

describe('shownForms', () => {
  const forms = [
    { formType: 'plural', form: 'stillinger' },
    { formType: 'verb_class', form: 'strong' },
    { formType: 'definite_singular', form: 'stillingen' },
  ];
  it('gives a noun its forms in dictionary order and leaves the notes out', () => {
    expect(shownForms({ partOfSpeech: 'noun', forms })).toEqual(['stillingen', 'stillinger']);
  });
  it('gives a phrase none: its forms are bare endings', () => {
    expect(shownForms({ partOfSpeech: 'phrase', forms: [{ formType: 'present', form: 'r' }] })).toEqual([]);
    expect(shownForms({ partOfSpeech: null })).toEqual([]);
  });
});

describe('splitLead', () => {
  it('parts the article and «å» from the word', () => {
    expect(splitLead('en stilling', noun)).toEqual({ lead: 'en', rest: 'stilling' });
    expect(splitLead('å hente', { partOfSpeech: 'verb', languageCode: 'nb' })).toEqual({ lead: 'å', rest: 'hente' });
    expect(splitLead('en gang til', { partOfSpeech: 'phrase', languageCode: 'nb' }).lead).toBe('');
  });
});

describe('fitWordSize', () => {
  it('keeps a long word whole, whatever the phone text size', () => {
    for (const scale of [1, 1.3]) {
      const size = fitWordSize('en konfirmasjonsforberedelse', 300, scale);
      expect(size * scale * 25 * 0.55).toBeLessThanOrEqual(300);
    }
  });
  it('is large for a short word and calmer for a sentence', () => {
    expect(fitWordSize('å hente', 300)).toBe(42);
    expect(fitWordSize('Håper du blir frisk snart!', 300)).toBe(32);
  });
});

describe('splitExample', () => {
  it('finds the word in another form', () => {
    const hente = { word: 'å hente', partOfSpeech: 'verb', languageCode: 'nb' };
    expect(splitExample('Jeg henter barna på skolen.', hente)).toEqual({ before: 'Jeg ', hit: 'henter', after: ' barna på skolen.' });
    expect(splitExample('Vi gikk hjem.', { word: 'gå', partOfSpeech: 'verb', forms: [{ form: 'gikk' }] })?.hit).toBe('gikk');
  });
  it('is null when the word is not there', () => {
    expect(splitExample('Hun leser.', noun)).toBeNull();
  });
});
