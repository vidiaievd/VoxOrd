import { shownPartOfSpeech, withArticle } from './cardText';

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
