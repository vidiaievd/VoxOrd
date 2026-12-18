import React from 'react';
import { Text, View } from 'react-native';
import type { SyllableArrow, ToneSyllables } from '../../api/soundSession';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';

const GLYPH: Record<SyllableArrow, string> = { up: '↗', down: '↘', level: '→' };

/**
 * The toneme as two syllables (platform plan 91, П-25; OQ-144 (в)): the stressed one and the
 * next — «as it should be» over «as you said it». Replaces the two F0 curves, which a voiceless
 * consonant broke. The arrows are the server's.
 *
 * Only the second arrow is drawn — the step from the stressed syllable to the next, which is what
 * tells the tonemes apart. The first (the slope inside the stressed vowel) is a fall for either
 * toneme and was taken away as the approved theory teaches it (platform plan 91, OQ-148; the web's
 * `tone-syllables.tsx` since Ф4, here since 1.8-159); the server still sends it. Its cell stays, so
 * the arrow stands under the second syllable.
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
      accessibilityLabel={`${label}: ${heads[1]} ${t(`soundSession.syllables.${arrows[1]}`)}`}
      style={{ flexDirection: 'row', alignItems: 'center' }}
    >
      <Text style={[typography.meta, labelWidth, { color: colors.neutral500 }]}>{label}</Text>
      <View style={cell} />
      <View style={cell}>
        <Text
          testID={`tone-arrow-${strong ? 'yours' : 'model'}`}
          style={{ fontSize: 26, lineHeight: 30, color: strong ? colors.accentBase : colors.neutral500 }}
        >
          {GLYPH[arrows[1]]}
        </Text>
      </View>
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
