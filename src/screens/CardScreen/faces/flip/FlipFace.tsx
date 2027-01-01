import React, { useEffect, useState } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { withArticle } from '../../../../lib/cardText';
import { useTheme } from '../../../../providers/ThemeProvider';
import {
  CARD_PADDING,
  CARD_RADIUS,
  CardMicResult,
  ExampleLine,
  SoundRow,
  useRecallPrompt,
  WordForms,
  WordKind,
  WordTitle,
} from '../../parts';
import type { CardFaceProps } from '../face';

const TURN_MS = 380;

const SIDE: ViewStyle = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  borderRadius: CARD_RADIUS,
  overflow: 'hidden',
};

/**
 * The classic flash card: the question on the front, a tap turns it over. The back repeats the
 * question small and gives the answer large, whichever way round the card is.
 */
export function FlipFace({ word, reverse, revealed, example, sound, mic, onTurn, onTrain }: CardFaceProps) {
  const { colors, typography } = useTheme();
  const prompt = useRecallPrompt(word, reverse);
  const turn = useSharedValue(revealed ? 1 : 0);
  /** The back is not in the tree before the first turn: a screen reader would read the answer. */
  const [opened, setOpened] = useState(revealed);
  if (revealed && !opened) setOpened(true);

  useEffect(() => {
    turn.value = withTiming(revealed ? 1 : 0, { duration: TURN_MS });
  }, [revealed, turn]);

  // The side facing away is made transparent at the edge: Android does not reliably hide it.
  const frontStyle = useAnimatedStyle(() => ({
    opacity: turn.value < 0.5 ? 1 : 0,
    transform: [{ perspective: 1200 }, { rotateY: `${turn.value * 180}deg` }],
  }));
  const backStyle = useAnimatedStyle(() => ({
    opacity: turn.value < 0.5 ? 0 : 1,
    transform: [{ perspective: 1200 }, { rotateY: `${turn.value * 180 - 180}deg` }],
  }));

  const medium = typography.cardTitleMedium.fontFamily;
  const body: ViewStyle = { flex: 1, padding: CARD_PADDING, gap: 12, alignItems: 'center', justifyContent: 'center' };
  const quiet = colors.accent300;
  const meaning = (size: number, color: string) => (
    <Text
      style={{ fontFamily: medium, fontSize: size, lineHeight: Math.round(size * 1.22), textAlign: 'center', color }}
    >
      {word.translation}
    </Text>
  );

  return (
    <View style={{ flex: 1 }}>
      <Animated.View
        style={[SIDE, { backgroundColor: colors.surface }, frontStyle]}
        pointerEvents={revealed ? 'none' : 'auto'}
        accessibilityElementsHidden={revealed}
        importantForAccessibility={revealed ? 'no-hide-descendants' : 'auto'}
      >
        <Pressable accessible={false} onPress={onTurn} style={body}>
          {reverse ? meaning(30, colors.text) : <WordTitle word={word} centered />}
          <WordKind word={word} centered />
          {reverse ? (
            <Text style={[typography.cardTitle, { textAlign: 'center', color: colors.accent300 }]}>{prompt}</Text>
          ) : (
            <View style={{ marginTop: 12 }}>
              <SoundRow sound={sound} mic={mic} withMic={false} centered />
            </View>
          )}
        </Pressable>
      </Animated.View>

      {opened ? (
        <Animated.View
          style={[SIDE, { backgroundColor: colors.accent800 }, backStyle]}
          pointerEvents={revealed ? 'auto' : 'none'}
          accessibilityElementsHidden={!revealed}
          importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
        >
          <Pressable accessible={false} onPress={onTurn} style={body}>
            {reverse ? (
              <>
                {meaning(18, quiet)}
                <WordTitle word={word} color={colors.accent100} centered />
              </>
            ) : (
              <>
                <QuestionWord word={word} color={quiet} />
                {meaning(30, colors.accent100)}
              </>
            )}
            <WordForms word={word} color={quiet} centered />
            {example ? (
              <View style={{ gap: 4 }}>
                <ExampleLine sentence={example.sentence} word={word} color={colors.accent100} centered />
                {example.translation ? (
                  <Text numberOfLines={3} style={[typography.body, { textAlign: 'center', color: quiet }]}>
                    {example.translation}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <View style={{ marginTop: 12, gap: 12, alignItems: 'center' }}>
              <CardMicResult mic={mic} onTrain={onTrain} quietColor={quiet} />
              <SoundRow sound={sound} mic={mic} withMic centered />
            </View>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

function QuestionWord({ word, color }: { word: CardFaceProps['word']; color: string }) {
  const { typography } = useTheme();
  return (
    <Text style={[typography.cardTitle, { fontSize: 19, lineHeight: 25, textAlign: 'center', color }]}>
      {withArticle(word)}
    </Text>
  );
}
