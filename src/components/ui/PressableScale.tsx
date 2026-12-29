import React, { ReactNode, useRef } from 'react';
import {
  Animated,
  GestureResponderEvent,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';

export interface PressableScaleProps
  extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Scale while pressed. Home §6.2: 0.98 over 100 ms. */
  pressedScale?: number;
}

/**
 * Keys that place the control in its parent. They belong on the outer `Pressable`: on the inner
 * view `flex: 1` meant «grow from zero inside a parent sized by its content» — a `Button` given
 * `flex` in a row collapsed to its border (platform plan 91, 1.8-82) — and `alignSelf` / margins
 * left a touch area wider than what is drawn.
 */
const OUTER_KEYS = [
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignSelf',
  'width',
  'minWidth',
  'maxWidth',
  'margin',
  'marginHorizontal',
  'marginVertical',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginStart',
  'marginEnd',
  'position',
  'top',
  'bottom',
  'left',
  'right',
  'start',
  'end',
  'zIndex',
] as const;

/** Splits a style into the part that places the control and the part that draws it. */
export function splitPressableStyle(style: StyleProp<ViewStyle>): {
  outer: ViewStyle;
  inner: ViewStyle;
} {
  const flat: Record<string, unknown> = { ...(StyleSheet.flatten(style) ?? {}) };
  const outer: Record<string, unknown> = {};
  for (const key of OUTER_KEYS) {
    if (flat[key] !== undefined) {
      outer[key] = flat[key];
      delete flat[key];
    }
  }
  return { outer: outer as ViewStyle, inner: flat as ViewStyle };
}

/**
 * Pressable that shrinks slightly while held; Android ripple in `accent800` on square-cornered
 * controls only. Android draws the ripple as the outer view's rectangle and cannot round it, so
 * behind a rounded control it showed as a square frame at the moment of the press.
 */
export function PressableScale({
  style,
  children,
  pressedScale = 0.98,
  onPressIn,
  onPressOut,
  ...rest
}: PressableScaleProps) {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const { outer, inner } = splitPressableStyle(style);
  const rounded = !!inner.borderRadius;

  const animate = (to: number) =>
    Animated.timing(scale, {
      toValue: to,
      duration: 100,
      useNativeDriver: true,
    }).start();

  return (
    <Pressable
      android_ripple={rounded ? undefined : { color: colors.accent800 }}
      onPressIn={(e: GestureResponderEvent) => {
        animate(pressedScale);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        animate(1);
        onPressOut?.(e);
      }}
      {...rest}
      style={outer}
    >
      <Animated.View style={[inner, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
