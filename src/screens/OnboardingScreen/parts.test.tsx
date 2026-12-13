import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('../../i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, language: 'uk' }) }));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').darkColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));
jest.mock('../../components/ui', () => ({ ChoiceOption: () => null, Icon: () => null }));

import { ProblemText, RevealProblemContext } from './parts';

describe('ProblemText — brought into view (plan 91, 1.8-117)', () => {
  it('asks the flow to reveal it once laid out', async () => {
    const reveal = jest.fn();
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(
        <RevealProblemContext.Provider value={reveal}>
          <ProblemText>Оберіть один із варіантів</ProblemText>
        </RevealProblemContext.Provider>,
      );
    });
    const line = r.root.findByType(Text);
    await act(async () => {
      line.props.onLayout({ nativeEvent: { layout: { x: 0, y: 900, width: 300, height: 20 } } });
    });
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it('renders nothing and asks nothing without a problem', async () => {
    const reveal = jest.fn();
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(
        <RevealProblemContext.Provider value={reveal}>
          <ProblemText>{null}</ProblemText>
        </RevealProblemContext.Provider>,
      );
    });
    expect(r.toJSON()).toBeNull();
    expect(reveal).not.toHaveBeenCalled();
  });

  it('stands alone outside a flow', async () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      r = ReactTestRenderer.create(<ProblemText>x</ProblemText>);
    });
    const line = r.root.findByType(Text);
    expect(() => line.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 1, height: 1 } } })).not.toThrow();
  });
});
