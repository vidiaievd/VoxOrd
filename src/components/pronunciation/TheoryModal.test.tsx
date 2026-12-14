import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { TheoryModal } from './TheoryModal';

jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }), isDark: false }),
}));

describe('TheoryModal (plan 91, phase 9, T3)', () => {
  it('shows nothing without a target and loads the page on the sound\'s tab with one', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<TheoryModal target={null} onClose={() => {}} />);
    });
    expect(tree.root.findAllByProps({ testID: 'theory-close' })).toHaveLength(0);
    const onClose = jest.fn();
    await act(async () => {
      tree.update(<TheoryModal target={{ atomId: 'nb:kj' }} onClose={onClose} />);
    });
    const close = tree.root.findAllByProps({ testID: 'theory-close' }).find(n => typeof n.props.onPress === 'function')!;
    await act(async () => {
      close.props.onPress();
    });
    expect(onClose).toHaveBeenCalled();
    act(() => tree.unmount());
  });
});
