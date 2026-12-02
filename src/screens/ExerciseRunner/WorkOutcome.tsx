import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  getAttemptKey,
  sendSelfRating,
  SELF_RATINGS,
  type AttemptKey,
  type SelfRating,
} from '../../api/learnerKey';
import { Icon } from '../../components/ui';
import { useOnFreeOwnPlan } from '../../hooks/useOnFreeOwnPlan';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { closePlusHint, takePlusHint } from '../../store/plusHintStore';
import { ColorScheme } from '../../theme/colors';
import { LearnerKeyPanel } from './LearnerKeyPanel';

export interface WorkOutcomeProps {
  exerciseId: string;
  /** The handed-in attempt — not necessarily the one the screen has open now. */
  attemptId: string;
  /**
   * What the caller knows of the attempt's state (its status, or the stage of the wait). A
   * change reads the key again: a model's verdict that lands while the screen waits opens it.
   */
  revision: string;
  /**
   * Off where the screen already shows the author's answer itself — `read_aloud` in mode `read`
   * (the passage is its own example and is on the screen).
   */
  showKey?: boolean;
}

/**
 * The end of free-form work for the learner (platform plan 91, step 1a.5; the web's
 * `WorkOutcome`): the author's answer under the work — after a verdict and, where nobody reviews
 * it (`NO_REVIEWER`), with the three buttons of the learner's own rating, which go to spaced
 * repetition only.
 *
 * Draws nothing while the key is read, when the read fails (offline included) or for work kept
 * on the phone: the card around it already says where the work went.
 */
export function WorkOutcome({ exerciseId, attemptId, revision, showKey = true }: WorkOutcomeProps) {
  const [read, setRead] = useState<AttemptKey | null>(null);
  const [rating, setRating] = useState<SelfRating | null>(null);

  useEffect(() => {
    let live = true;
    // A re-read keeps the previous answer on screen until the new one lands.
    getAttemptKey(exerciseId, attemptId)
      .then(answer => {
        if (!live || answer === null) return;
        setRead(answer);
        setRating(answer.selfRating);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [exerciseId, attemptId, revision]);

  if (read === null) return null;
  const selfRated = read.status === 'NO_REVIEWER';
  const keyShown = showKey && read.key !== null;
  if (!keyShown && !selfRated) return null;

  return (
    <View style={{ marginTop: 16, gap: 14 }}>
      {keyShown && read.key !== null ? <LearnerKeyPanel learnerKey={read.key} showRubric={selfRated} /> : null}
      {selfRated ? (
        <SelfRatingCard
          exerciseId={exerciseId}
          attemptId={attemptId}
          rating={rating}
          hasKey={read.key !== null}
          onRated={setRating}
        />
      ) : null}
      {selfRated ? <PlusHint attemptId={attemptId} /> : null}
    </View>
  );
}

function SelfRatingCard({
  exerciseId,
  attemptId,
  rating,
  hasKey,
  onRated,
}: {
  exerciseId: string;
  attemptId: string;
  rating: SelfRating | null;
  hasKey: boolean;
  onRated: (rating: SelfRating) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [busy, setBusy] = useState<SelfRating | null>(null);
  const [problem, setProblem] = useState<'closed' | 'failed' | null>(null);

  const labelOf = (r: SelfRating) =>
    r === 'GOOD'
      ? t('exerciseRunner.selfReview.ratingGood')
      : r === 'HARD'
      ? t('exerciseRunner.selfReview.ratingHard')
      : t('exerciseRunner.selfReview.ratingAgain');

  if (rating !== null) {
    return (
      <Text style={styles.note} accessibilityLiveRegion="polite">
        <Text style={styles.strong}>{t('exerciseRunner.selfReview.ratedAs', { rating: labelOf(rating) })}</Text>{' '}
        {t('exerciseRunner.selfReview.ratedWhy')}
      </Text>
    );
  }

  const rate = async (choice: SelfRating) => {
    if (busy !== null) return;
    setBusy(choice);
    setProblem(null);
    const outcome = await sendSelfRating(exerciseId, attemptId, choice);
    setBusy(null);
    if (outcome.ok) onRated(outcome.rating);
    else setProblem(outcome.reason);
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.ask}>
        {hasKey ? t('exerciseRunner.selfReview.askWithKey') : t('exerciseRunner.selfReview.askWithoutKey')}
      </Text>
      <Text style={styles.note}>{t('exerciseRunner.selfReview.askWhy')}</Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {SELF_RATINGS.map(choice => {
          const off = (busy !== null && busy !== choice) || problem === 'closed';
          return (
            <TouchableOpacity
              key={choice}
              style={[styles.choice, choice === 'GOOD' && styles.choiceGood, off && styles.choiceOff]}
              disabled={busy !== null || problem === 'closed'}
              onPress={() => void rate(choice)}
              accessibilityRole="button"
              accessibilityLabel={labelOf(choice)}
            >
              {busy === choice ? (
                <ActivityIndicator size="small" color={colors.accentBase} />
              ) : (
                <Text style={[styles.choiceText, choice === 'GOOD' && styles.choiceTextGood]}>{labelOf(choice)}</Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
      {problem !== null ? (
        <Text style={styles.note} accessibilityLiveRegion="polite">
          {problem === 'closed' ? t('exerciseRunner.selfReview.rateClosed') : t('exerciseRunner.selfReview.rateFailed')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One quiet line for a learner on the free plan (platform plan 91, phase 1a, point 7): no modal,
 * no lock, no banner — and not on every card (`plusHintStore` keeps the count).
 */
function PlusHint({ attemptId }: { attemptId: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const freePlan = useOnFreeOwnPlan();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!freePlan) return;
    let live = true;
    void takePlusHint(attemptId, Date.now()).then(take => {
      if (live) setShown(take);
    });
    return () => {
      live = false;
    };
  }, [attemptId, freePlan]);

  if (!shown || !freePlan) return null;
  return (
    <View style={styles.hintRow}>
      <Text style={[styles.hint, { flex: 1 }]}>{t('exerciseRunner.selfReview.plusHint')}</Text>
      <TouchableOpacity
        onPress={() => {
          void closePlusHint(Date.now());
          setShown(false);
        }}
        accessibilityRole="button"
        accessibilityLabel={t('exerciseRunner.selfReview.plusHintClose')}
        hitSlop={10}
      >
        <Icon name="X" size={14} color={colors.neutral500} />
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    ask: { fontSize: 15, fontWeight: '500', color: colors.text, lineHeight: 21 },
    note: { fontSize: 13, lineHeight: 18, color: colors.neutral400 },
    strong: { fontWeight: '600', color: colors.text },
    choices: { gap: 8 },
    choice: {
      minHeight: 44,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.neutral800,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 10,
    },
    choiceGood: { borderColor: colors.accentBase },
    choiceOff: { opacity: 0.5 },
    choiceText: { fontSize: 15, fontWeight: '500', color: colors.text },
    choiceTextGood: { color: colors.accentBase },
    hintRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    hint: { fontSize: 12, color: colors.neutral500 },
  });
