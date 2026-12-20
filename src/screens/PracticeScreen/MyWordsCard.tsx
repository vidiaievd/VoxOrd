import React from 'react';
import { Text, View } from 'react-native';
import { Icon, PressableScale, Tag } from '../../components/ui';
import type { MyWordsSummary } from '../../hooks/usePracticeHome';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { radii } from '../../theme/spacing';

/**
 * The «My words» entry (Practice §6.3, card row): the total, how many await a translation and,
 * as a set row does, how many of its words are due — the set itself is not listed among the
 * sets (platform plan 91, 1.8-180); the screen it opens leads on to it.
 */
export function MyWordsCard({
  summary,
  due = 0,
  onPress,
}: {
  summary: MyWordsSummary | null;
  /** Words of the «My words» sets due now. */
  due?: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const sub =
    summary === null
      ? null
      : [
          t('practice.myWordsRow', { count: summary.total }),
          summary.pending > 0 ? t('practice.myWordsPending', { count: summary.pending }) : null,
        ]
          .filter(Boolean)
          .join(' · ');
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={sub ? `${t('practice.myWordsTitle')}. ${sub}` : t('practice.myWordsTitle')}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: colors.surface,
        borderRadius: radii.card,
        paddingVertical: 13,
        paddingHorizontal: 16,
      }}
    >
      <Icon name="BookmarkSimple" size={20} color={colors.neutral300} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { color: colors.text }]}>{t('practice.myWordsTitle')}</Text>
        {sub ? (
          <Text style={[typography.meta, { color: colors.neutral500 }]}>{sub}</Text>
        ) : null}
      </View>
      {due > 0 ? <Tag variant="accent" label={String(due)} /> : null}
      <Icon name="CaretRight" size={16} color={colors.neutral600} />
    </PressableScale>
  );
}
