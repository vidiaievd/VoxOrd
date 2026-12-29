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
