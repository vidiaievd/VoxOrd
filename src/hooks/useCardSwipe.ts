import { useCallback, useMemo, useRef } from 'react';
import { Dimensions } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { SwipeDirection } from './useCard';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.3;
const MAX_TILT_DEG = 7;
const LEAVE_MS = 240;

/**
 * A card thrown off to one side, by the finger or by `leave`. It stays off screen while the answer
 * is written and the next card is read, and comes back only if that failed; the next card must be
 * a new mount (`key`). A card on its way out takes no second verdict.
 */
export function useCardSwipe({
  held,
  onLeaving,
  onSwipe,
}: {
  /** The card does not move: its answer must be seen first, or the learner is being recorded. */
  held: boolean;
  onLeaving: () => void;
  onSwipe: (direction: SwipeDirection) => void | Promise<void>;
}) {
  const translateX = useSharedValue(0);
  const opacity = useSharedValue(1);
  const gone = useSharedValue(false);
  const leaving = useRef(false);

  const settle = useCallback(
    async (direction: SwipeDirection) => {
      try {
        await onSwipe(direction);
      } catch (e) {
        console.warn('[Cards] The answer was not taken:', e);
        leaving.current = false;
        gone.value = false;
        translateX.value = withTiming(0, { duration: 200 });
        opacity.value = withTiming(1, { duration: 200 });
      }
    },
    [onSwipe, gone, translateX, opacity],
  );

  const leave = useCallback(
    (direction: SwipeDirection) => {
      if (held || leaving.current) return;
      leaving.current = true;
      gone.value = true;
      onLeaving();
      translateX.value = withTiming((direction === 'right' ? 1.5 : -1.5) * SCREEN_WIDTH, { duration: LEAVE_MS });
      opacity.value = withTiming(0, { duration: LEAVE_MS }, finished => {
        'worklet';
        if (finished) scheduleOnRN(settle, direction);
      });
    },
    [held, onLeaving, settle, gone, translateX, opacity],
  );

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        // A tap that slips a little is still a tap.
        .activeOffsetX([-10, 10])
        .onUpdate(e => {
          if (held || gone.value) return;
          translateX.value = e.translationX;
        })
        .onEnd(e => {
          if (gone.value) return;
          if (!held && Math.abs(e.translationX) > SWIPE_THRESHOLD) {
            scheduleOnRN(leave, e.translationX > 0 ? 'right' : 'left');
          } else {
            // Not far enough, or held: a drag the recording began under is let go where it started.
            translateX.value = withTiming(0, { duration: 200 });
          }
        }),
    [held, leave, gone, translateX],
  );

  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: translateX.value },
      {
        rotate: `${interpolate(
          translateX.value,
          [-SWIPE_THRESHOLD, 0, SWIPE_THRESHOLD],
          [-MAX_TILT_DEG, 0, MAX_TILT_DEG],
          'clamp',
        )}deg`,
      },
    ],
  }));
  const rightStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, SWIPE_THRESHOLD], [0, 1], 'clamp'),
  }));
  const leftStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, -SWIPE_THRESHOLD], [0, 1], 'clamp'),
  }));

  return { gesture, cardStyle, rightStyle, leftStyle, leave };
}
