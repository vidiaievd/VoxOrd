import React, { forwardRef, useCallback, useImperativeHandle, useState } from 'react';
import { Dimensions, Pressable, Text, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Button, Tag } from '../../components/ui';
import { Word } from '../../db/words';
import { CardExample, SwipeDirection } from '../../hooks/useCard';
import { useCardSound } from '../../hooks/useWordSound';
import { useTranslation } from '../../i18n';
import type { CardDirection } from '../../lib/cardDirection';
import { isNorwegian, shownPartOfSpeech, withArticle } from '../../lib/cardText';
import { partOfSpeechLabel } from '../../lib/partOfSpeech';
import { useTheme } from '../../providers/ThemeProvider';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.3;
const MAX_TILT_DEG = 8;

export const CARD_WIDTH = 300;
export const CARD_HEIGHT = 420;

export interface FlipCardHandle {
  /** The accessible alternative to the gesture: throws the card off like a swipe would. */
  swipe: (direction: SwipeDirection) => void;
}

interface FlipCardProps {
  word: Word;
  /** `reverse`: the meaning first, the word on the back (platform plan 106, К2). */
  direction?: CardDirection;
  example?: CardExample | null;
  onSwipe: (direction: SwipeDirection) => void;
  onFlip: () => void;
  requireFlip?: boolean; // if true — swipe blocked until card is flipped
}

/**
 * The active card of the self-assessment stack (Practice §8.2): the word, a tap shows the
 * translation under a hairline, a swipe past the threshold decides. A reverse card starts
 * with the translation and shows the word on the tap; until then it makes no sound and has no
 * speaker, which would give the answer away (platform plan 106, Р2). While dragged the card
 * tilts up to ±8° and a tag — «I know» to the right, «Repeat» to the left — appears in its
 * corner; the right edge also turns `accent700`.
 */
export const FlipCard = forwardRef<FlipCardHandle, FlipCardProps>(function FlipCard(
  { word, direction = 'forward', example = null, onSwipe, onFlip, requireFlip },
  ref,
) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();

  const [isFlipped, setIsFlipped] = useState(false);

  const translateX = useSharedValue(0);
  const opacity = useSharedValue(1);

  const sound = useCardSound(
    { key: word.id, text: word.word, language: word.languageCode, audioMediaId: word.audioMediaId },
    isFlipped,
  );
  const { cancel } = sound;

  const flip = useCallback(() => {
    if (!isFlipped) onFlip();
    setIsFlipped(prev => !prev);
  }, [isFlipped, onFlip]);

  const handleSwipe = useCallback(
    (direction: SwipeDirection) => {
      'worklet';
      // The word of a card on its way out is not heard any more (plan 106, Р1).
      scheduleOnRN(cancel);
      const toX =
        direction === 'right' ? SCREEN_WIDTH * 1.5 : -SCREEN_WIDTH * 1.5;

      translateX.value = withTiming(toX, { duration: 300 });
      opacity.value = withTiming(0, { duration: 300 }, () => {
        'worklet';
        scheduleOnRN(onSwipe, direction);
        translateX.value = 0;
        opacity.value = 1;
      });
    },
    [onSwipe, translateX, opacity, cancel],
  );

  useImperativeHandle(
    ref,
    () => ({
      swipe: direction => {
        if (requireFlip && !isFlipped) return;
        handleSwipe(direction);
      },
    }),
    [handleSwipe, requireFlip, isFlipped],
  );

  const panGesture = Gesture.Pan()
    .onUpdate(e => {
      // Block drag if flip is required and card not yet flipped
      if (requireFlip && !isFlipped) return;
      translateX.value = e.translationX;
    })
    .onEnd(e => {
      if (requireFlip && !isFlipped) return;
      if (e.translationX > SWIPE_THRESHOLD) {
        handleSwipe('right');
      } else if (e.translationX < -SWIPE_THRESHOLD) {
        handleSwipe('left');
      } else {
        translateX.value = withTiming(0, { duration: 200 });
      }
    });

  const cardStyle = useAnimatedStyle(() => ({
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
    opacity: opacity.value,
  }));

  const tagRightStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, SWIPE_THRESHOLD], [0, 1], 'clamp'),
  }));
  const tagLeftStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, -SWIPE_THRESHOLD], [0, 1], 'clamp'),
  }));
  const edgeStyle = useAnimatedStyle(() => ({
    borderColor: translateX.value > 8 ? colors.accent700 : 'transparent',
  }));

  const reverse = direction === 'reverse';
  const shownWord = withArticle(word);
  const pos = shownPartOfSpeech(word);
  const meta = pos ? partOfSpeechLabel(pos, t) : null;
  const prompt = t(isNorwegian(word.languageCode) ? 'card.sayInNorwegian' : 'card.sayInLanguage');
  const front = reverse ? `${word.translation}. ${prompt}` : `${shownWord}. ${t('card.tapToReveal')}`;

  const metaLine = meta ? (
    <Text style={[typography.secondary, { color: colors.neutral500 }]}>{meta}</Text>
  ) : null;
  const hint = (
    <Text style={[typography.secondary, { color: colors.neutral500 }]}>
      {requireFlip ? t('card.flipFirst') : t('card.tapToReveal')}
    </Text>
  );
  const wordRow = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={{ flex: 1, fontSize: 32, lineHeight: 38, fontWeight: '500', color: colors.text }}>
        {shownWord}
      </Text>
      {sound.canSay ? (
        <Button
          variant="ghost"
          size={40}
          iconOnly
          icon="SpeakerHigh"
          accessibilityLabel={t('reviewSession.listen')}
          onPress={sound.say}
        />
      ) : null}
    </View>
  );
  const exampleBlock = example ? (
    <View style={{ gap: 4 }}>
      <Text numberOfLines={3} style={[typography.body, { color: colors.text }]}>
        {example.sentence}
      </Text>
      {example.translation ? (
        <Text numberOfLines={3} style={[typography.secondary, { color: colors.neutral500 }]}>
          {example.translation}
        </Text>
      ) : null}
    </View>
  ) : null;
  const divided = {
    borderTopWidth: 1,
    borderTopColor: colors.neutral800,
    paddingTop: 16,
    gap: 16,
  };

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        style={[
          {
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            borderRadius: 14,
            backgroundColor: colors.surface,
            borderWidth: 1,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.3,
            shadowRadius: 14,
            elevation: 6,
          },
          cardStyle,
          edgeStyle,
        ]}
      >
        <Pressable
          onPress={flip}
          accessibilityRole="button"
          accessibilityLabel={isFlipped ? `${shownWord}. ${word.translation}` : front}
          style={{ flex: 1, padding: 24, gap: 16, justifyContent: 'center' }}
        >
          <Animated.View
            pointerEvents="none"
            style={[{ position: 'absolute', top: 16, right: 16 }, tagRightStyle]}
          >
            <Tag variant="accent" label={t('card.learned')} />
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[{ position: 'absolute', top: 16, left: 16 }, tagLeftStyle]}
          >
            <Tag variant="neutral" label={t('card.repeat')} />
          </Animated.View>

          {reverse ? (
            <>
              <Text style={{ fontSize: 26, lineHeight: 32, fontWeight: '500', color: colors.text }}>
                {word.translation}
              </Text>
              {metaLine}
              {isFlipped ? (
                <View style={divided}>
                  {wordRow}
                  {exampleBlock}
                </View>
              ) : (
                <>
                  <Text style={[typography.body, { color: colors.accent300 }]}>{prompt}</Text>
                  {hint}
                </>
              )}
            </>
          ) : (
            <>
              {wordRow}
              {metaLine}
              {isFlipped ? (
                <View style={divided}>
                  <Text style={{ fontSize: 20, lineHeight: 26, color: colors.text }}>
                    {word.translation}
                  </Text>
                  {exampleBlock}
                </View>
              ) : (
                hint
              )}
            </>
          )}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
});
