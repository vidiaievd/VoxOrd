import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { LessonKind } from '../../api/types';
import { LessonReaderScreen } from './index';

/** Which parts of the reader each kind of lesson is given (platform plan 107). */

let mockKind: LessonKind = 'text';

// A declaration, not a constant: the mocks below are made before any constant of this file.
function mockStub(name: string) {
  return () => {
    const { View } = require('react-native');
    return require('react').createElement(View, { testID: name });
  };
}

jest.mock('../../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));
jest.mock('../../providers/ModalProvider', () => ({ useModal: () => ({ show: jest.fn() }) }));
jest.mock('../../hooks/useAccountPrefs', () => ({ useTranslationLanguage: () => 'uk' }));
jest.mock('../../hooks/useLessonReader', () => ({
  useLessonReader: () => ({
    status: 'loaded',
    data: {
      kind: mockKind,
      title: 'Fredag kveld',
      targetLanguage: 'nb',
      variantId: 'v1',
      mediaIds: ['clip'],
      glossary: [],
      paragraphs: [{ target: '**Sara:** Hei!', translation: 'Привіт!' }],
    },
  }),
}));
jest.mock('../../hooks/useMarkLessonRead', () => ({
  useMarkLessonRead: () => ({ status: 'idle', markAsRead: jest.fn() }),
}));
jest.mock('../../hooks/useNextStep', () => ({ useNextStep: () => ({ screen: null, label: 'next' }) }));
jest.mock('../../hooks/useUnitNumber', () => ({ useUnitNumber: () => 1 }));
jest.mock('../../hooks/useNarration', () => ({
  useNarrationId: (ids: string[]) => ids[0] ?? null,
  useNarration: () => ({ status: 'idle', position: 0, duration: 0, speed: 1 }),
}));
jest.mock('../../hooks/useDialoguePlayer', () => ({
  useDialoguePlayer: () => ({ bar: {}, current: null, loading: null, failed: null }),
}));
jest.mock('../../hooks/useSettings', () => ({ useSettings: () => ({ readerFontSize: 17 }) }));
jest.mock('../../hooks/useProsody', () => ({
  useLessonProsody: () => null,
  useProsodySettings: () => ({ mode: 'meaning', lens: 'stress', legend: false }),
  wantsProsody: () => false,
}));
jest.mock('../../store/settingsStore', () => ({ settingsStore: {}, READER_FONT_SIZES: [15, 17, 20] }));
jest.mock('../../store/wordCaptureQueueStore', () => ({
  wordCaptureQueueStore: { flush: async () => new Map() },
}));
jest.mock('../../lib/myWordsSync', () => ({ syncMyWords: jest.fn() }));
jest.mock('./ParagraphView', () => ({ ParagraphView: mockStub('paragraph') }));
jest.mock('./DialogueView', () => ({ DialogueView: mockStub('dialogue') }));
jest.mock('./AudioLessonView', () => ({ AudioLessonView: mockStub('audio') }));
jest.mock('./NarrationBar', () => ({ NarrationBar: mockStub('player') }));
jest.mock('./RelatedMaterial', () => ({ RelatedMaterial: mockStub('related') }));
jest.mock('../../components/prosody/LessonSentenceDrill', () => ({ LessonSentenceDrill: () => null }));
jest.mock('../../components/prosody/ProsodyControls', () => ({ ProsodyControls: mockStub('prosody') }));
jest.mock('../../components/prosody/ProsodyLegend', () => ({ ProsodyLegend: () => null }));
jest.mock('../../components/pronunciation/TheoryButton', () => ({ TheoryButton: mockStub('theory') }));

async function partsOf(kind: LessonKind): Promise<string[]> {
  mockKind = kind;
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(
      <LessonReaderScreen
        lessonId="l"
        courseId="c"
        unitId="u"
        onBack={jest.fn()}
        onOpenRule={jest.fn()}
        onOpenExercises={jest.fn()}
        onOpen={jest.fn()}
      />,
    );
  });
  const parts = ['paragraph', 'dialogue', 'player', 'related', 'prosody', 'theory'].filter(
    id => r.root.findAll(n => n.props.testID === id).length > 0,
  );
  await act(async () => r.unmount());
  return parts;
}

describe('LessonReaderScreen', () => {
  it('gives a dialogue its player and lines, without theory and pronunciation', async () => {
    expect(await partsOf('dialogue')).toEqual(['dialogue', 'player', 'related']);
  });

  it('leaves a text and an explanation as they were', async () => {
    expect(await partsOf('text')).toEqual(['paragraph', 'player', 'related', 'prosody', 'theory']);
    expect(await partsOf('guide')).toEqual(['paragraph']);
  });
});
