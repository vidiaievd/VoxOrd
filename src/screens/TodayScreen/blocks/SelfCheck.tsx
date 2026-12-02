import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { SELF_CHECK_MAX, unratedSelfChecks, type Submission } from '../../../api/submissions';
import { Icon } from '../../../components/ui';
import { useMySubmissions } from '../../../hooks/useMySubmissions';
import { useTranslation } from '../../../i18n';
import type { Screen } from '../../../navigation/screens';
import { useTheme } from '../../../providers/ThemeProvider';
import { radii, spacing } from '../../../theme/spacing';
import { useRegisterRefresh } from '../refresh';

interface SelfCheckProps {
  onNavigate: (screen: Screen) => void;
}

/**
 * «Self-check» (plan 96, П-15): work nobody reviews, still waiting for the learner's own
 * rating — up to three rows and «and N more». A row opens its exercise in the runner, which
 * shows the handed-in work with the three rating buttons; a row of older work the engine
 * cannot place in a unit is shown without a link. Nothing at all when every such work is rated.
 *
 * The list reloads when Today mounts again, so a rating given in the runner takes its row away
 * on the way back (the cached row shows for the length of one fetch).
 */
export function SelfCheck({ onNavigate }: SelfCheckProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const { submissions, refresh } = useMySubmissions();
  useRegisterRefresh(refresh);

  const unrated = unratedSelfChecks(submissions);
  if (unrated.length === 0) return null;
  const shown = unrated.slice(0, SELF_CHECK_MAX);
  const more = unrated.length - shown.length;

  const open = (s: Submission) => {
    if (!s.unitId || !s.containerId) return;
    // The exercise alone: Back from the runner lands on its unit.
    onNavigate({
      name: 'ExerciseRunner',
      exerciseIds: [s.exerciseId],
      startIndex: 0,
      unitId: s.unitId,
      courseId: s.containerId,
    });
  };

  return (
    <View
      testID="today-self-check"
      style={{
        backgroundColor: colors.surface,
        borderRadius: radii.card,
        padding: spacing.cardPadding,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="ListChecks" size={18} color={colors.neutral400} />
        <Text style={[typography.overline, { color: colors.neutral400, flex: 1 }]}>
          {t('today.selfCheck.title')}
        </Text>
      </View>
      <Text style={[typography.secondary, { color: colors.neutral400 }]}>{t('today.selfCheck.body')}</Text>
      {shown.map((s) => {
        const title = s.title ?? t('submission.fallbackTitle');
        const linked = Boolean(s.unitId && s.containerId);
        return (
          <View key={s.attemptId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={[typography.body, { color: colors.text, flex: 1 }]} numberOfLines={2}>
              {title}
            </Text>
            {linked ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${t('today.selfCheck.rate')}: ${title}`}
                hitSlop={{ top: 8, bottom: 8 }}
                onPress={() => open(s)}
              >
                <Text style={[typography.secondary, { color: colors.accent300 }]}>{t('today.selfCheck.rate')}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {more > 0 ? (
        <Text style={[typography.secondary, { color: colors.neutral400 }]}>
          {t('today.selfCheck.more', { count: more })}
        </Text>
      ) : null}
    </View>
  );
}
