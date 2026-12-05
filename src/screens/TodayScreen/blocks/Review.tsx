import React from 'react';
import { Text, View } from 'react-native';
import { Button, Icon, PressableScale } from '../../../components/ui';
import type { DueCount } from '../../../hooks/useDueCount';
import { useDueSplit } from '../../../hooks/useDueSplit';
import { useTranslation } from '../../../i18n';
import { useTheme } from '../../../providers/ThemeProvider';
import { radii, spacing } from '../../../theme/spacing';
import { ReviewSkeleton } from './Skeleton';

interface ReviewProps {
  due: DueCount;
  onOpenPractice: () => void;
  onStart: () => void;
}

/** A card takes about this long; the server gives no estimate (Home spec §6.2, block 5). */
const SECONDS_PER_CARD = 20;

/** Block 5: what is due, and the way in. With nothing due it says so and offers no button. */
export function Review({ due, onOpenPractice, onStart }: ReviewProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const split = useDueSplit(due);

  if (due.status === 'loading') return <ReviewSkeleton />;

  const frame = {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.cardPadding,
  };

  // No number to show: say what to do, never that something broke (the web's rule).
  if (due.count === null) {
    return (
      <PressableScale
        accessibilityRole="button"
        onPress={onOpenPractice}
        style={{ ...frame, gap: 4 }}
      >
        <Text style={[typography.overline, { color: colors.neutral400 }]}>
          {t('today.reviewTitle')}
        </Text>
        <Text style={[typography.body, { color: colors.neutral400 }]}>
          {t('today.reviewUnavailableHint')}
        </Text>
      </PressableScale>
    );
  }

  if (due.count === 0) {
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t('today.reviewNone')}
        onPress={onOpenPractice}
        style={{ ...frame, flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <Icon name="CheckCircle" size={28} color={colors.accentBase} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.cardTitle, { color: colors.text }]}>
            {t('today.reviewNone')}
          </Text>
          {due.reviewedToday ? (
            <Text style={[typography.meta, { color: colors.neutral500 }]}>
              {t('today.reviewedToday', { count: due.reviewedToday })}
            </Text>
          ) : null}
        </View>
      </PressableScale>
    );
  }

  const minutes = Math.ceil((due.count * SECONDS_PER_CARD) / 60);
  const caption = split
    ? t('today.reviewSplit', { words: split.words, exercises: split.exercises })
    : due.fromReplica
      ? t('today.reviewOffline')
      : null;
  // The session drills words; with none due, «Start» opens the exercises to review instead
  // of an empty session (platform plan 91, 1.8-75).
  const start = split && split.words === 0 ? onOpenPractice : onStart;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${t('today.reviewTitle')}: ${due.count} ${t('today.reviewDueNow', { min: minutes })}`}
      onPress={onOpenPractice}
      style={{ ...frame, gap: 12 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="Repeat" size={18} color={colors.neutral400} />
        <Text style={[typography.overline, { color: colors.neutral400 }]}>
          {t('today.reviewTitle')}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Text style={[typography.bigNumber, { color: colors.text }]}>{due.count}</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[typography.body, { color: colors.text }]}>
            {t('today.reviewDueNow', { min: minutes })}
          </Text>
          {caption ? (
            <Text style={[typography.meta, { color: colors.neutral500 }]}>{caption}</Text>
          ) : null}
        </View>
        <Button variant="secondary" size={44} label={t('today.reviewStartShort')} onPress={start} />
      </View>
    </PressableScale>
  );
}
