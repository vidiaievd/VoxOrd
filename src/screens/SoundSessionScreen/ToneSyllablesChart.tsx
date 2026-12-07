import React from 'react';
import { Text, View } from 'react-native';
import type { SyllableArrow, ToneSyllables } from '../../api/soundSession';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';

const GLYPH: Record<SyllableArrow, string> = { up: '↗', down: '↘', level: '→' };

/**
 * The toneme as two syllables (platform plan 91, П-25; OQ-144 (в)): the stressed one and the
 * next, an arrow in each for where the voice goes — «as it should be» over «as you said it».
 * Replaces the two F0 curves, which a voiceless consonant broke. The arrows are the server's.
 */
export function ToneSyllablesChart({ syllables }: { syllables: ToneSyllables }) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const heads = syllables.labels ?? [
    t('soundSession.syllables.syllable', { n: 1 }),
    t('soundSession.syllables.syllable', { n: 2 }),
  ];
  const labelWidth = { width: 116 };
  const cell = { width: 72, alignItems: 'center' as const };

  const row = (label: string, arrows: [SyllableArrow, SyllableArrow], strong: boolean) => (
    <View
      accessible
      accessibilityLabel={`${label}: ${heads[0]} ${t(`soundSession.syllables.${arrows[0]}`)}, ${heads[1]} ${t(
        `soundSession.syllables.${arrows[1]}`,
      )}`}
      style={{ flexDirection: 'row', alignItems: 'center' }}
    >
      <Text style={[typography.meta, labelWidth, { color: colors.neutral500 }]}>{label}</Text>
      {arrows.map((a, i) => (
        <View key={i} style={cell}>
          <Text
            testID={`tone-arrow-${strong ? 'yours' : 'model'}-${i}`}
            style={{ fontSize: 26, lineHeight: 30, color: strong ? colors.accentBase : colors.neutral500 }}
          >
            {GLYPH[a]}
          </Text>
        </View>
      ))}
    </View>
  );

  return (
    <View style={{ gap: 4 }}>
      <Text style={[typography.meta, { color: colors.neutral500 }]}>
        {t('soundSession.syllables.caption')}
      </Text>
      <View style={{ flexDirection: 'row' }} importantForAccessibility="no-hide-descendants">
        <View style={labelWidth} />
        {heads.map((h, i) => (
          <View key={i} style={cell}>
            <Text style={[typography.body, { color: colors.text }]}>{h}</Text>
          </View>
        ))}
      </View>
      {row(t('soundSession.syllables.model'), syllables.reference, false)}
      {row(t('soundSession.syllables.yours'), syllables.learner, true)}
    </View>
  );
}
