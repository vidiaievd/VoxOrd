import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { lightColors } from '../../theme/colors';
import { ParagraphView } from './ParagraphView';
import type { ReaderTextStyle } from './captureContext';

jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../theme/colors').lightColors }),
}));

jest.mock('../../providers/ModalProvider', () => ({
  useModal: () => ({ show: jest.fn(), config: null }),
}));

jest.mock('../../api/media', () => ({ getMediaAsset: jest.fn() }));

/** The outer frame of the paragraph, flattened. */
function frame(tone: ReaderTextStyle['tone']) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(
      <ParagraphView
        paragraph={{ target: 'Jeg heter Anna.', translation: null } as never}
        paragraphIndex={0}
        glossaryIndex={new Map()}
        textStyle={{ fontSize: 17, tone }}
      />,
    );
  });
  return StyleSheet.flatten(r.root.findAllByType(View)[0]!.props.style);
}

describe('ParagraphView narration mark (OQ-130 б)', () => {
  it('marks the paragraph being read with an accent bar and ground', () => {
    const current = frame('current');
    expect(current.borderLeftColor).toBe(lightColors.accent);
    expect(current.backgroundColor).toBe(lightColors.accent900);
  });

  it('leaves the others unmarked in the same frame, so no text moves', () => {
    for (const tone of ['plain', 'read', 'unread'] as const) {
      const other = frame(tone);
      expect(other.borderLeftColor).toBe('transparent');
      expect(other.backgroundColor).toBeUndefined();
      expect(other.borderLeftWidth).toBe(frame('current').borderLeftWidth);
      expect(other.paddingLeft).toBe(frame('current').paddingLeft);
    }
  });
});

describe('ParagraphView translation (platform plan 107, П4)', () => {
  it('is opened and closed by a word, not by an icon', () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = ReactTestRenderer.create(
        <ParagraphView
          paragraph={{ target: 'Jeg heter Anna.', translation: 'Мене звати Анна.' } as never}
          paragraphIndex={0}
          glossaryIndex={new Map()}
          textStyle={{ fontSize: 17, tone: 'plain' }}
        />,
      );
    });
    const shown = () => JSON.stringify(r.toJSON());
    const toggle = () => r.root.findAll((n) => n.props.accessibilityState?.expanded !== undefined)[0]!;

    expect(shown()).toContain('lessonReader.lineTranslation');
    expect(shown()).not.toContain('Мене звати Анна.');
    act(() => toggle().props.onPress());
    expect(shown()).toContain('Мене звати Анна.');
    act(() => toggle().props.onPress());
    expect(shown()).not.toContain('Мене звати Анна.');
  });
});

describe('ParagraphView words placed by the server (platform plan 903)', () => {
  it('underlines every piece of an inflected phrase, not only stored forms', () => {
    const target = 'På jobben hadde alle det travelt.';
    const entry = { id: 'w1', word: 'ha det travelt', translation: 'спешить' };
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = ReactTestRenderer.create(
        <ParagraphView
          paragraph={
            {
              target,
              translation: null,
              words: ['hadde', 'det travelt'].map(text => ({
                start: target.indexOf(text),
                end: target.indexOf(text) + text.length,
                vocabularyItemId: 'w1',
              })),
            } as never
          }
          paragraphIndex={0}
          glossaryIndex={new Map([['ha det travelt', entry as never]])}
          textStyle={{ fontSize: 17, tone: 'plain' }}
        />,
      );
    });
    const underlined = r.root
      .findAllByType(Text)
      .filter(node => StyleSheet.flatten(node.props.style)?.textDecorationLine === 'underline')
      .map(node => node.props.children);
    expect(underlined).toEqual(['hadde', 'det travelt']);
  });
});

describe('ParagraphView author notes (1.8-202)', () => {
  const target = 'Jeg tar te i stedet for kaffe.';
  const note = {
    id: 'span-1',
    paragraphIndex: 0,
    charStart: target.indexOf('i stedet for'),
    charEnd: target.indexOf('i stedet for') + 'i stedet for'.length,
    kind: 'chunk' as const,
    refId: null,
    textSnapshot: 'i stedet for',
    note: 'Вместо чего-то.',
  };

  it('marks the phrase and opens its note from the sign after it', () => {
    const onOpenSpan = jest.fn();
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = ReactTestRenderer.create(
        <ParagraphView
          paragraph={{ target, translation: null } as never}
          paragraphIndex={0}
          glossaryIndex={new Map()}
          textStyle={{ fontSize: 17, tone: 'plain' }}
          spans={[note]}
          onOpenSpan={onOpenSpan}
        />,
      );
    });

    const sign = r.root.find(
      node => (node.type as unknown) === 'Text' && node.props.accessibilityLabel === 'lessonReader.showNote',
    );
    act(() => sign.props.onPress());

    expect(onOpenSpan).toHaveBeenCalledWith(note);
    // A tint, not an underline: Android draws an underline in the text's colour, and the
    // phrase would look like a glossary word.
    const tinted = r.root.findAll(
      node =>
        (node.type as unknown) === 'Text' &&
        StyleSheet.flatten(node.props.style)?.backgroundColor !== undefined,
    );
    expect(tinted.length).toBeGreaterThan(0);
  });

  it('keeps the note on a phrase with words the server placed (platform plan 903)', () => {
    const onOpenSpan = jest.fn();
    const entry = { id: 'w1', word: 'kaffe', translation: 'кофе' };
    const word = (text: string, id: string) => ({
      start: target.indexOf(text),
      end: target.indexOf(text) + text.length,
      vocabularyItemId: id,
    });
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = ReactTestRenderer.create(
        <ParagraphView
          paragraph={
            { target, translation: null, words: [word('stedet', 'w2'), word('kaffe', 'w1')] } as never
          }
          paragraphIndex={0}
          glossaryIndex={
            new Map([
              ['kaffe', entry as never],
              ['sted', { id: 'w2', word: 'sted', translation: 'место' } as never],
            ])
          }
          textStyle={{ fontSize: 17, tone: 'plain' }}
          spans={[note]}
          onOpenSpan={onOpenSpan}
        />,
      );
    });

    const signs = r.root.findAll(
      node => (node.type as unknown) === 'Text' && node.props.accessibilityLabel === 'lessonReader.showNote',
    );
    expect(signs).toHaveLength(1);
    act(() => signs[0]!.props.onPress());
    expect(onOpenSpan).toHaveBeenCalledWith(note);

    const underlined = r.root
      .findAllByType(Text)
      .filter(node => StyleSheet.flatten(node.props.style)?.textDecorationLine === 'underline')
      .map(node => node.props.children);
    expect(underlined).toEqual(['stedet', 'kaffe']);
  });
});
