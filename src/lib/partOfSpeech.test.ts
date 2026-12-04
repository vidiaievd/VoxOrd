import { partOfSpeechLabel } from './partOfSpeech';

const t = (path: string) => `<${path}>`;

describe('partOfSpeechLabel', () => {
  it('names the enum values of vocabulary items', () => {
    expect(partOfSpeechLabel('NOUN', t)).toBe('<vocabulary.posNoun>');
    expect(partOfSpeechLabel('adjective', t)).toBe('<vocabulary.posAdjective>');
  });

  it('names the short tags of the lesson glossary the same way (1.8-58)', () => {
    expect(partOfSpeechLabel('adj', t)).toBe('<vocabulary.posAdjective>');
    expect(partOfSpeechLabel('adv', t)).toBe('<vocabulary.posAdverb>');
    expect(partOfSpeechLabel('prep', t)).toBe('<vocabulary.posPreposition>');
    expect(partOfSpeechLabel('conj', t)).toBe('<vocabulary.posConjunction>');
  });

  it('keeps an unknown value as it came rather than blank', () => {
    expect(partOfSpeechLabel('determiner', t)).toBe('determiner');
  });
});
