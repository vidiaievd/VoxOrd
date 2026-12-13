import React from 'react';
import { Text, View } from 'react-native';
import type { ReferenceClip } from '../../api/soundSession';
import { Button } from '../../components/ui';
import { useClipPlayer } from '../../hooks/useClipPlayer';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';

/**
 * The model clips of the step's words — each word in its carrier frame — one button each, and
 * beside it «Слово», the word alone, when it has a reference (platform plan 91, П-23). Starting
 * one silences the other.
 */
export function ClipButtons({
  clips,
  wordClips = {},
}: {
  clips: ReferenceClip[];
  /** Word → link of the word alone (`useWordClips`). */
  wordClips?: Record<string, string>;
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
        const alone = wordClips[c.word];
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
            {alone !== undefined ? (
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
          </View>
        );
      })}
    </View>
  );
}
