import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { ThemeProvider } from '../../providers/ThemeProvider';
import { Button } from './Button';
import { PressableScale, splitPressableStyle } from './PressableScale';

jest.mock('../../hooks/useSettings', () => ({
  useSettings: () => ({ theme: 'dark' }),
}));

/**
 * 1.8-82: «Don't remember» / «Check» of the spelling phase were 6 px tall — `flex: 1` sat on
 * the view inside the Pressable, which grew from zero in a parent sized by its content.
 */
describe('splitPressableStyle', () => {
  it('puts what places the control outside and what draws it inside', () => {
    const { outer, inner } = splitPressableStyle([
      { height: 48, borderWidth: 1, alignSelf: 'flex-start', paddingHorizontal: 16 },
      { flex: 1.4, marginTop: 8 },
    ]);
    expect(outer).toEqual({ flex: 1.4, alignSelf: 'flex-start', marginTop: 8 });
    expect(inner).toEqual({ height: 48, borderWidth: 1, paddingHorizontal: 16 });
  });

  it('takes an empty style', () => {
    expect(splitPressableStyle(undefined)).toEqual({ outer: {}, inner: {} });
  });
});

describe('Button in a row', () => {
  it('gives flex to the pressable and keeps its height on the drawn view', () => {
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <ThemeProvider>
          <Button label="Проверить" onPress={() => undefined} style={{ flex: 1 }} />
        </ThemeProvider>,
      );
    });
    // The host view the Pressable renders carries the button's role.
    const pressable = tree.root.find(
      n => typeof n.type === 'string' && n.props.accessibilityRole === 'button',
    );
    expect(StyleSheet.flatten(pressable.props.style)).toMatchObject({ flex: 1 });
    const drawn = pressable.find(
      n => typeof n.type === 'string' && StyleSheet.flatten(n.props.style)?.height === 48,
    );
    expect(StyleSheet.flatten(drawn.props.style).flex).toBeUndefined();
  });
});

describe('the Android ripple', () => {
  const ripple = (style: object) => {
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <ThemeProvider>
          <PressableScale style={style} />
        </ThemeProvider>,
      );
    });
    return tree.root.findAll(n => 'android_ripple' in n.props)[0]!.props.android_ripple;
  };

  it('is not drawn behind a rounded control, where it would show as a square', () => {
    expect(ripple({ height: 46, borderRadius: 23 })).toBeUndefined();
    expect(ripple({ height: 46 })).toBeDefined();
  });
});
