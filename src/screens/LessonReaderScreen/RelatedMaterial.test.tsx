import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { RelatedMaterial } from './RelatedMaterial';
import { Button } from '../../components/ui';
import type { TextRelated } from '../../hooks/useTextRelated';

let mockRelated: TextRelated;
jest.mock('../../hooks/useTextRelated', () => ({ useTextRelated: () => mockRelated }));
jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: { body: {} },
  }),
}));
jest.mock('../../components/ui', () => ({ Button: () => null }));

const onOpenRule = jest.fn();
const onOpenExercises = jest.fn();

function show(practiceIds: string[]) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = ReactTestRenderer.create(
      <RelatedMaterial
        lessonId="text"
        unitId="m1"
        courseId="course"
        practiceIds={practiceIds}
        onOpenRule={onOpenRule}
        onOpenExercises={onOpenExercises}
      />,
    );
  });
  return r.root;
}

beforeEach(() => {
  mockRelated = {
    grammar: [{ atomId: 'x', title: 's-passiv', rule: { ruleId: 'r', unitId: 'm2' } }],
    exerciseIds: ['a'],
  };
});

describe('RelatedMaterial', () => {
  it('opens the rule in the unit it stands in', () => {
    const link = show(['a', 'b'])
      .findAllByType(Text)
      .find(node => node.props.accessibilityRole === 'link')!;
    act(() => link.props.onPress());
    expect(onOpenRule).toHaveBeenCalledWith('r', 'm2');
  });

  it('offers the exercises of the text when they differ from the set the text leads into', () => {
    const button = show(['a', 'b']).findByType(Button);
    act(() => button.props.onPress());
    expect(onOpenExercises).toHaveBeenCalledWith(['a']);
  });

  it('does not offer the same set twice', () => {
    expect(show(['a']).findAllByType(Button)).toHaveLength(0);
  });

  it('shows nothing when there is neither grammar nor exercises', () => {
    mockRelated = { grammar: [], exerciseIds: [] };
    expect(show([]).findAllByType(Text)).toHaveLength(0);
  });
});
