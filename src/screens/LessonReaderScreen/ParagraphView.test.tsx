import React from 'react';
import { StyleSheet, View } from 'react-native';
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
});
