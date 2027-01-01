import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  sendDispute,
  type AdvisoryRemark,
  type AdvisoryReview,
  type AdvisorySpeechMark,
  type DisputeRow,
  type SpeechTaskResult,
} from '../../api/learnerKey';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';

export interface Dispute {
  busy: boolean;
  /** Why the last try was not taken; null — nothing to say. */
  problem: 'rated' | 'failed' | null;
  toggle: (row: DisputeRow, index: number, disputed: boolean) => void;
}

/** «I said something else» and «I disagree» (plan 104): the answer replaces the review shown. */
export function useDispute(
  exerciseId: string,
  attemptId: string,
  onReview: (advisory: AdvisoryReview) => void,
): Dispute {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Dispute['problem']>(null);

  const toggle = (row: DisputeRow, index: number, disputed: boolean) => {
    setBusy(true);
    setProblem(null);
    void sendDispute(exerciseId, attemptId, row, index, disputed).then(outcome => {
      setBusy(false);
      if (outcome.ok) onReview(outcome.advisory);
      else setProblem(outcome.reason);
    });
  };

  return { busy, problem, toggle };
}

export function useResultStyle(): (result: SpeechTaskResult) => { label: string; color: string } {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return result =>
    result === 'yes'
      ? { label: t('exerciseRunner.selfReview.speech.taskYes'), color: colors.success }
      : result === 'partly'
      ? { label: t('exerciseRunner.selfReview.speech.taskPartly'), color: colors.text }
      : { label: t('exerciseRunner.selfReview.speech.taskNo'), color: colors.danger };
}

/** A quiet underlined action: «I disagree», «Example answer», «Collapse». */
export function QuietButton({
  label,
  onPress,
  disabled = false,
  expanded,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  expanded?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      style={[styles.quiet, disabled && styles.off]}
      accessibilityRole="button"
      accessibilityState={{ disabled, ...(expanded === undefined ? {} : { expanded }) }}
    >
      <Text style={styles.quietText}>{label}</Text>
    </TouchableOpacity>
  );
}

/** One speech task's mark: its name, the result, why, and the learner's «I disagree». */
export function SpeechMarkBox({
  mark,
  name,
  dispute,
}: {
  mark: AdvisorySpeechMark;
  /** Null until the names are read, or for a task this map does not know. */
  name: string | null;
  dispute: Dispute;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const result = useResultStyle()(mark.result);
  return (
    <View style={styles.markBox}>
      <View style={styles.markHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t('exerciseRunner.selfReview.speech.task')}</Text>
          {name !== null ? <Text style={styles.name}>{name}</Text> : null}
        </View>
        <Text style={[styles.result, { color: result.color }]}>{result.label}</Text>
      </View>
      {mark.reason !== '' ? <Text style={styles.body}>{mark.reason}</Text> : null}
      {mark.disputed ? <Text style={styles.note}>{t('exerciseRunner.selfReview.speech.noted')}</Text> : null}
      <QuietButton
        label={
          mark.disputed
            ? t('exerciseRunner.selfReview.speech.agreeAgain')
            : t('exerciseRunner.selfReview.speech.disagree')
        }
        disabled={dispute.busy}
        onPress={() => dispute.toggle('speech-marks', mark.index, !mark.disputed)}
      />
    </View>
  );
}

/**
 * «I said something else» under a remark. Offered only until the work is rated: the rules of the
 * remarks leave with the rating.
 */
export function RemarkDispute({
  remark,
  rated,
  spoken,
  dispute,
}: {
  remark: AdvisoryRemark;
  rated: boolean;
  spoken: boolean;
  dispute: Dispute;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <>
      {remark.disputed ? <Text style={styles.note}>{t('exerciseRunner.selfReview.speech.withdrawn')}</Text> : null}
      {rated ? null : (
        <QuietButton
          label={
            remark.disputed
              ? t('exerciseRunner.selfReview.speech.restore')
              : spoken
              ? t('exerciseRunner.selfReview.speech.saidOther')
              : t('exerciseRunner.selfReview.speech.notMistake')
          }
          disabled={dispute.busy}
          onPress={() => dispute.toggle('remarks', remark.index, !remark.disputed)}
        />
      )}
    </>
  );
}

export function DisputeProblem({ dispute }: { dispute: Dispute }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  if (dispute.problem === null) return null;
  return (
    <Text style={[styles.note, { color: colors.danger }]} accessibilityLiveRegion="polite">
      {dispute.problem === 'rated'
        ? t('exerciseRunner.selfReview.speech.disputeRated')
        : t('exerciseRunner.selfReview.speech.disputeFailed')}
    </Text>
  );
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    quiet: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
    quietText: { fontSize: 13, color: colors.neutral400, textDecorationLine: 'underline' },
    off: { opacity: 0.6 },
    markBox: {
      gap: 4,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: colors.accent900,
    },
    markHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    label: { fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.neutral400 },
    name: { fontSize: 14, fontWeight: '600', color: colors.text },
    result: { fontSize: 13, fontWeight: '600' },
    body: { fontSize: 13.5, lineHeight: 19, color: colors.text },
    note: { fontSize: 12.5, lineHeight: 17, color: colors.neutral400 },
  });
