import React from 'react';
import { Text, View } from 'react-native';
import { Icon, PressableScale } from '../../components/ui';
import { templateName, useTranslation, useUiLanguage } from '../../i18n';
import type { DueExerciseRow as DueExerciseRowData } from '../../lib/exerciseReview';
import { useTheme } from '../../providers/ThemeProvider';
import { radii } from '../../theme/spacing';
import { contentIcon } from '../UnitContentsScreen/contentIcon';

const DAY_MS = 24 * 60 * 60 * 1000;

function calendarDaysBetween(at: Date, now: Date): number {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((day(now) - day(at)) / DAY_MS);
}

/**
 * An exercise whose cards are due (platform plan 91, 1.8-75): the template's icon, the
 * exercise and «Gap fill · due today / yesterday / 12 Oct». Doing it again in the runner is
 * the review: the attempt rates its cards.
 */
export function DueExerciseRow({ row, onPress }: { row: DueExerciseRowData; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const uiLanguage = useUiLanguage();

  const at = new Date(row.dueAt);
  const days = calendarDaysBetween(at, new Date());
  let when = at.toISOString().slice(0, 10);
  if (days <= 0) when = t('practice.whenToday');
  else if (days === 1) when = t('practice.whenYesterday');
  else {
    try {
      when = at.toLocaleDateString(uiLanguage, { day: 'numeric', month: 'short' });
    } catch {
      // The ISO day is still true.
    }
  }
  const type = templateName(row.templateCode, uiLanguage) ?? t('practice.mistakeUntitled');
  const title = row.title ?? type;
  // An untitled exercise is already named by its type: the unit says which one it is
  // («Gap fill · Gap fill · due yesterday» told two of them apart by nothing; 1.8-76).
  const sub = t('practice.dueExerciseSub', {
    type: row.title === null ? (row.unitTitle ?? type) : type,
    when,
  });

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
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
      <Icon
        name={contentIcon({ contentType: 'exercise', lessonKind: null }, row.templateCode)}
        size={20}
        color={colors.neutral300}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[typography.body, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[typography.meta, { color: colors.neutral500 }]} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <Icon name="CaretRight" size={16} color={colors.neutral600} />
    </PressableScale>
  );
}
