import React from 'react';
import { Text, View } from 'react-native';
import type { ReferenceClip } from '../../api/soundSession';
import { Button } from '../../components/ui';
import { useClipPlayer } from '../../hooks/useClipPlayer';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';

/**
 * The model clips of the step's words, one button each. A framed step (the toneme) has the word in its
 * carrier frame, and beside it «Слово», the word alone, when it has a reference (platform plan 91,
 * П-23); a step said alone (plan 91, Ф5 / F1) has the word alone as its clip, and «Медленно» slows
 * that clip (F3б). Starting one silences the other.
 */

/** The word alone said slower, as the trainer's «0.75×». */
const SLOW_RATE = 0.75;

export function ClipButtons({
  clips,
  wordClips = {},
  slowAllowed = false,
  framed = true,
}: {
  clips: ReferenceClip[];
  /** Word → link of the word alone (`useWordClips`). */
  wordClips?: Record<string, string>;
  /** «Slowly» beside the word alone — not on a step of length or toneme, where the speed is the lesson. */
  slowAllowed?: boolean;
  /** The clips are the word in its carrier frame; false — the word alone, so no «Слово» beside it. */
  framed?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const player = useClipPlayer();

  if (clips.length === 0) {
    return (
      <Text style={[typography.meta, { color: colors.neutral500 }]}>
        {t('soundSession.step.noClip')}
      </Text>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      {clips.map(c => {
        // A clip of the word alone is itself what «Слово» would play.
        const alone = framed ? wordClips[c.word] : c.url;
        return (
          <View key={c.word} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button
              size={44}
              variant="secondary"
              icon="SpeakerHigh"
              label={clips.length === 1 ? t('soundSession.step.listen') : c.word}
              accessibilityLabel={`${t('soundSession.step.listen')}: ${c.word}`}
              onPress={() => {
                void player.play({ id: c.word, url: c.url });
              }}
            />
            {alone !== undefined && framed ? (
              <Button
                size={44}
                variant="secondary"
                icon="SpeakerHigh"
                label={t('soundSession.step.wordAlone')}
                accessibilityLabel={t('soundSession.step.wordAloneA11y', { word: c.word })}
                onPress={() => {
                  void player.play({ id: `alone:${c.word}`, url: alone });
                }}
              />
            ) : null}
            {alone !== undefined && slowAllowed ? (
              <Button
                size={44}
                variant="secondary"
                icon="SpeakerHigh"
                label={t('soundSession.step.slow')}
                accessibilityLabel={t('soundSession.step.slowA11y', { word: c.word })}
                onPress={() => {
                  void player.play({ id: `slow:${c.word}`, url: alone, speed: SLOW_RATE });
                }}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
