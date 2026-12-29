import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { CardScreen } from './index';

const mockMarkSpent = jest.fn();
jest.mock('../../hooks/useWordCheckAccess', () => ({
  platformLanguage: (code: string) => (code === 'no' ? 'nb' : code),
  useWordCheckAccess: () => ({ offeredFor: () => true, markSpent: mockMarkSpent, markUnavailable: jest.fn() }),
}));
const mockSwipe = jest.fn();
jest.mock('../../hooks/useCard', () => ({
  useCard: () => ({
    word: { id: 1, word: 'gjøre seg til', languageCode: 'no', platformItemId: 'item-1' },
    direction: 'forward',
    example: null,
    limitReached: false,
    limit: 20,
    isLoading: false,
    isEmpty: false,
    answered: 0,
    total: 3,
    onSwipe: mockSwipe,
    onFlip: jest.fn(),
  }),
}));
jest.mock('../../hooks/usePersonalSession', () => ({ useOwnedTracking: () => undefined }));
jest.mock('./CardStage', () => {
  const { View } = require('react-native');
  return {
    CardStage: (props: object) => <View testID="card" {...props} />,
  };
});
jest.mock('../ExerciseRunner/PronunciationTrainer', () => {
  const { View } = require('react-native');
  return { TrainerScreen: (props: object) => <View testID="trainer" {...props} /> };
});
jest.mock('../../services/trainerSource', () => ({ wordTrainerSource: (of: object) => of }));
jest.mock('../../services/recorder', () => ({ createNativeRecorder: jest.fn() }));
jest.mock('../../components/practice', () => ({ SessionHeader: () => null }));
jest.mock('../../components/ui', () => ({ Button: () => null, Icon: () => null, ProgressTrack: () => null, Skeleton: () => null }));
jest.mock('./faces', () => ({ useCardFace: () => () => null }));
jest.mock('./parts', () => ({ CARD_GUTTER: 18, CARD_RADIUS: 24 }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('../../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../providers/ThemeProvider', () => ({ useTheme: () => ({ colors: {} }) }));

describe('CardScreen with the trainer (plan 106, К5)', () => {
  it('opens it over the card on its words and comes back to the same card', () => {
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(<CardScreen deck={{ id: 1, title: 'Set' } as never} onBack={jest.fn()} />);
    });
    const find = (id: string) => tree.root.findAll(n => typeof n.type === 'string' && n.props.testID === id);
    const words = [{ text: 'gjøre', score: 30, weak: true }];
    act(() => find('card')[0]!.props.onTrain(words));
    expect(find('trainer')[0]!.props.source).toMatchObject({
      vocabularyItemId: 'item-1',
      language: 'nb',
      words,
      onSpent: mockMarkSpent,
    });
    expect(find('card')).toHaveLength(1);
    act(() => find('trainer')[0]!.props.onClose());
    expect(find('trainer')).toHaveLength(0);
    expect(find('card')).toHaveLength(1);
    expect(mockSwipe).not.toHaveBeenCalled();
  });
});
