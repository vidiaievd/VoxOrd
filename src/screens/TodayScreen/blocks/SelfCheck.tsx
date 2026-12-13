import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { SelfRating } from '../../../api/learnerKey';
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
 * Work a model has read in advisory mode (platform plan 91, 1.8-91) carries its suggestion on
 * the row («AI suggests: With difficulty», or «AI is reading…»); when any row has one, the block
 * is «Checked by AI — confirm the rating» instead of «Self-check». The rating stays the learner's,
 * given in the runner as before.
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
  const advised = unrated.some(suggestionOf);
  const ratingLabel = (r: SelfRating) =>
    r === 'GOOD'
      ? t('exerciseRunner.selfReview.ratingGood')
      : r === 'HARD'
      ? t('exerciseRunner.selfReview.ratingHard')
      : t('exerciseRunner.selfReview.ratingAgain');

  const open = (s: Submission) => {
    if (!s.unitId || !s.containerId) return;
    // The exercise alone, to be rated: Back from the runner returns here (plan 91, 1.4.8).
    onNavigate({
      name: 'ExerciseRunner',
      exerciseIds: [s.exerciseId],
      startIndex: 0,
      unitId: s.unitId,
      courseId: s.containerId,
      origin: 'today',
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
        <Icon
          name={advised ? 'Sparkle' : 'ListChecks'}
          size={18}
          color={advised ? colors.accent300 : colors.neutral400}
        />
        <Text style={[typography.overline, { color: advised ? colors.accent300 : colors.neutral400, flex: 1 }]}>
          {advised ? t('today.selfCheck.advisoryTitle') : t('today.selfCheck.title')}
        </Text>
      </View>
      <Text style={[typography.secondary, { color: colors.neutral400 }]}>
        {advised ? t('today.selfCheck.advisoryBody') : t('today.selfCheck.body')}
      </Text>
      {shown.map((s) => {
        const title = s.title ?? t('submission.fallbackTitle');
        const linked = Boolean(s.unitId && s.containerId);
        const suggested = suggestionOf(s);
        const reading = s.advisory?.status === 'pending';
        const action = suggested !== null ? t('today.selfCheck.confirm') : t('today.selfCheck.rate');
        return (
          <View key={s.attemptId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.body, { color: colors.text }]} numberOfLines={2}>
                {title}
              </Text>
              {suggested !== null || reading ? (
                <Text style={[typography.secondary, { color: colors.neutral400 }]}>
                  {suggested !== null
                    ? t('today.selfCheck.suggested', { rating: ratingLabel(suggested) })
                    : t('today.selfCheck.reading')}
                </Text>
              ) : null}
            </View>
            {linked ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${action}: ${title}`}
                hitSlop={{ top: 8, bottom: 8 }}
                onPress={() => open(s)}
              >
                <Text style={[typography.secondary, { color: colors.accent300 }]}>{action}</Text>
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

/** The rating a model's ready advisory review suggests for this row, or null. */
function suggestionOf(s: Submission): SelfRating | null {
  return s.advisory?.status === 'ready' ? s.advisory.suggestedRating : null;
}
