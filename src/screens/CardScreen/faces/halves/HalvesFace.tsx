import React from 'react';
import { Pressable, Text, View } from 'react-native';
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

/**
 * A card of two halves: the language being learned always on top, the learner's own always below,
 * each on its own ground. The half that is the answer is covered until it is opened, so nothing
 * moves when it is, and a reverse card is told apart at a glance.
 */
export function HalvesFace({ word, reverse, revealed, example, sound, mic, onTurn, onTrain }: CardFaceProps) {
  const { colors, typography } = useTheme();
  const prompt = useRecallPrompt(word, reverse);
  const wordShown = !reverse || revealed;
  const meaningShown = reverse || revealed;

  const cover = (
    <Text style={[typography.cardTitleMedium, { fontSize: 18, lineHeight: 24, textAlign: 'center', color: colors.accent300 }]}>
      {prompt}
    </Text>
  );

  return (
    <Pressable
      accessible={false}
      // Opened, it stays open: there is no other side to look at again.
      onPress={revealed ? undefined : onTurn}
      style={{ flex: 1, borderRadius: CARD_RADIUS, overflow: 'hidden' }}
    >
      <View
        style={{
          // Grows over the lower half only when a long word, its forms and a score do not fit.
          flexGrow: 0,
          flexShrink: 0,
          flexBasis: 'auto',
          minHeight: '58%',
          padding: CARD_PADDING,
          paddingTop: 32,
          gap: 16,
          justifyContent: wordShown ? 'space-between' : 'center',
          backgroundColor: wordShown ? colors.surface : colors.neutral900,
        }}
      >
        {wordShown ? (
          <>
            <View style={{ gap: 6 }}>
              <WordTitle word={word} />
              <WordKind word={word} />
              {revealed ? <WordForms word={word} /> : null}
              {revealed && example ? <ExampleLine sentence={example.sentence} word={word} /> : null}
            </View>
            <View style={{ gap: 12 }}>
              {revealed ? <CardMicResult mic={mic} onTrain={onTrain} /> : null}
              <SoundRow sound={sound} mic={mic} withMic={revealed} />
            </View>
          </>
        ) : (
          cover
        )}
      </View>
      <View
        style={{
          flex: 1,
          minHeight: 96,
          paddingHorizontal: CARD_PADDING,
          paddingVertical: 16,
          gap: 8,
          justifyContent: 'center',
          backgroundColor: meaningShown ? colors.accent800 : colors.accent900,
        }}
      >
        {meaningShown ? (
          <>
            <Text
              style={{
                fontFamily: typography.cardTitleMedium.fontFamily,
                fontSize: 26,
                lineHeight: 32,
                color: colors.accent100,
              }}
            >
              {word.translation}
            </Text>
            {revealed && example?.translation ? (
              <Text numberOfLines={3} style={[typography.cardTitle, { lineHeight: 22, color: colors.accent300 }]}>
                {example.translation}
              </Text>
            ) : null}
          </>
        ) : (
          cover
        )}
      </View>
    </Pressable>
  );
}
