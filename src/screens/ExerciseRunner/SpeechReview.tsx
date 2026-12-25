import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type {
  AdvisoryReview,
  AdvisorySpeech,
  AdvisorySpeechPrompt,
  ReadAloudKey,
} from '../../api/learnerKey';
import { useTranslation } from '../../i18n';
import { useTrainSound } from '../../navigation/trainSound';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';
import { aspectLabel } from './AiReviewPanel';
import {
  DisputeProblem,
  QuietButton,
  RemarkDispute,
  SpeechMarkBox,
  useResultStyle,
  type Dispute,
} from './advisoryRows';

/** What the screen of a live answer knows and the review does not (plan 104). */
export interface SpeechScreen {
  /** The exercise's language — names the tasks and decides the pronunciation link. */
  language: string;
  prompts: { id: string; label: string; partner: string | null }[];
  /** The learner's own recording of a prompt, or null when there is none to play. */
  renderTake: (itemId: string) => React.ReactNode;
  onRedo?: () => void;
  /**
   * What the review draws itself, so the screen need not repeat it: `takes` — the recordings,
   * prompt by prompt; `redo` — «record again».
   */
  onShown?: (shown: { takes: boolean; redo: boolean }) => void;
}

/** The review can be drawn prompt by prompt: at least one of them was made out. */
export function anyReviewed(speech: AdvisorySpeech | null): boolean {
  return speech !== null && speech.prompts.some(p => p.status === 'reviewed');
}

function RedoButton({ onRedo, filled = false }: { onRedo: () => void; filled?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity
      style={[styles.redo, filled && styles.redoFilled]}
      onPress={onRedo}
      accessibilityRole="button"
    >
      <Text style={[styles.redoText, filled && styles.redoTextFilled]}>
        {t('exerciseRunner.selfReview.speech.recordAgain')}
      </Text>
    </TouchableOpacity>
  );
}

/** Nothing could be made out: no marks, no suggestion, and not a zero. */
export function SpeechNotMadeOut({ onRedo }: { onRedo: (() => void) | undefined }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {t('exerciseRunner.selfReview.speech.notMadeOutTitle')}
      </Text>
      <Text style={styles.body}>{t('exerciseRunner.selfReview.speech.notMadeOutBody')}</Text>
      {onRedo !== undefined ? <RedoButton onRedo={onRedo} filled /> : null}
    </View>
  );
}

/** A live answer's review, prompt by prompt (platform plan 104, mockup 6). */
export function SpeechReviewCards({
  advisory,
  speech,
  screen,
  examples,
  names,
  rated,
  dispute,
}: {
  advisory: AdvisoryReview;
  speech: AdvisorySpeech;
  screen: SpeechScreen;
  /** The author's example answers, by prompt, where they may be shown. */
  examples: ReadAloudKey['prompts'];
  names: ReadonlyMap<string, string>;
  rated: boolean;
  dispute: Dispute;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const train = useTrainSound();
  const reviewed = speech.prompts.filter(p => p.status === 'reviewed').length;
  const wholeWork = advisory.speechMarks.filter(m => m.itemKey === null);

  return (
    <View style={{ gap: 12 }} testID="speech-review">
      <View style={styles.card}>
        <Text style={styles.aiLabel}>✦ {t('exerciseRunner.selfReview.advisory.label')}</Text>
        <Text style={styles.body}>
          <Text style={styles.strong}>
            {t('exerciseRunner.selfReview.speech.points', { points: speech.points, count: speech.max })}
          </Text>
          {' · '}
          {t('exerciseRunner.selfReview.speech.reviewedCount', { done: reviewed, count: speech.prompts.length })}
        </Text>
        {advisory.comment !== null ? <Text style={styles.summary}>{advisory.comment}</Text> : null}
        <Text style={styles.note}>
          {t('exerciseRunner.selfReview.speech.caveatStart')}
          <Text style={styles.unsure}>{t('exerciseRunner.selfReview.speech.caveatDotted')}</Text>
          {t('exerciseRunner.selfReview.speech.caveatEnd')}
        </Text>
        {wholeWork.map(mark => (
          <SpeechMarkBox key={mark.index} mark={mark} name={names.get(mark.taskKey) ?? null} dispute={dispute} />
        ))}
      </View>

      {speech.prompts.map((prompt, i) => (
        <PromptCard
          key={prompt.itemId}
          prompt={prompt}
          first={i === 0}
          advisory={advisory}
          speech={speech}
          screen={screen}
          example={examples.find(p => p.id === prompt.itemId)?.model ?? null}
          names={names}
          rated={rated}
          dispute={dispute}
        />
      ))}

      <DisputeProblem dispute={dispute} />
      <Text style={styles.note}>{t('exerciseRunner.selfReview.speech.notByEar')}</Text>
      {/* The trainer is Norwegian only. */}
      {train !== null && screen.language.startsWith('nb') ? (
        <QuietButton
          testID="train-pronunciation"
          label={t('exerciseRunner.selfReview.speech.trainPronunciation')}
          onPress={() => train()}
        />
      ) : null}
    </View>
  );
}

function PromptCard({
  prompt,
  first,
  advisory,
  speech,
  screen,
  example,
  names,
  rated,
  dispute,
}: {
  prompt: AdvisorySpeechPrompt;
  first: boolean;
  advisory: AdvisoryReview;
  speech: AdvisorySpeech;
  screen: SpeechScreen;
  example: string | null;
  names: ReadonlyMap<string, string>;
  rated: boolean;
  dispute: Dispute;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const resultStyle = useResultStyle();
  const own = screen.prompts.find(p => p.id === prompt.itemId);
  const title = own?.label ?? prompt.itemId;
  const remarks = advisory.remarks.filter(r => r.itemId === prompt.itemId);
  const marks = advisory.speechMarks.filter(m => m.itemKey === prompt.itemId);
  const [open, setOpen] = useState(
    () => first || remarks.length > 0 || marks.some(m => m.result !== 'yes'),
  );
  const [exampleShown, setExampleShown] = useState(false);

  const heading = (right: React.ReactNode) => (
    <View style={styles.head}>
      <Text accessibilityRole="header" style={[styles.title, { flex: 1 }]}>
        {title}
      </Text>
      {right}
    </View>
  );

  if (prompt.status === 'unclear') {
    return (
      <View style={styles.card} testID={`prompt-${prompt.itemId}`}>
        {heading(<Text style={styles.note}>{t('exerciseRunner.selfReview.speech.noScore')}</Text>)}
        {screen.renderTake(prompt.itemId)}
        <Text style={styles.body}>
          <Text style={styles.strong}>{t('exerciseRunner.selfReview.speech.notMadeOutTitle')}.</Text>{' '}
          {t('exerciseRunner.selfReview.speech.unclearBody')}
        </Text>
        {screen.onRedo !== undefined ? <RedoButton onRedo={screen.onRedo} /> : null}
      </View>
    );
  }

  return (
    <View style={styles.card} testID={`prompt-${prompt.itemId}`}>
      {heading(
        prompt.points !== null && prompt.max !== null ? (
          <Text style={styles.strong}>
            {t('exerciseRunner.selfReview.speech.promptPoints', { points: prompt.points, max: prompt.max })}
          </Text>
        ) : null,
      )}

      {!open
        ? marks.map(mark => {
            const result = resultStyle(mark.result);
            return (
              <View key={mark.index} style={styles.head}>
                <Text style={[styles.body, { flex: 1 }]}>
                  {names.get(mark.taskKey) ?? t('exerciseRunner.selfReview.speech.task')}
                </Text>
                <Text style={[styles.strong, { color: result.color }]}>{result.label}</Text>
              </View>
            );
          })
        : null}

      {open ? (
        <View style={{ gap: 10 }}>
          {own?.partner != null ? (
            <Text style={styles.body}>
              <Text style={styles.strong}>{t('exerciseRunner.selfReview.speech.partner')}</Text> {own.partner}
            </Text>
          ) : null}
          {screen.renderTake(prompt.itemId)}
          <View style={{ gap: 2 }}>
            <Text style={styles.label}>{t('exerciseRunner.selfReview.speech.heard')}</Text>
            <Text style={styles.heard}>
              {prompt.words.map((word, i) => (
                <Text key={i} style={word.agreed ? undefined : styles.unsure}>
                  {i > 0 ? ' ' : ''}
                  {word.text}
                </Text>
              ))}
            </Text>
          </View>

          {marks.map(mark => (
            <SpeechMarkBox key={mark.index} mark={mark} name={names.get(mark.taskKey) ?? null} dispute={dispute} />
          ))}

          {remarks.map(remark => (
            <View key={remark.index} style={styles.remark}>
              <Text style={styles.label}>{aspectLabel(t, remark.aspect)}</Text>
              {remark.fragment !== null ? (
                <Text style={styles.heard}>
                  {remark.suggestion !== null ? (
                    <>
                      <Text style={styles.struck}>{remark.fragment}</Text>
                      {' → '}
                      <Text style={styles.strong}>{remark.suggestion}</Text>
                    </>
                  ) : (
                    remark.fragment
                  )}
                </Text>
              ) : null}
              <Text style={styles.body}>{remark.comment}</Text>
              <RemarkDispute remark={remark} rated={rated} spoken dispute={dispute} />
            </View>
          ))}
          {remarks.length === 0 ? (
            <Text style={styles.body}>{t('exerciseRunner.selfReview.speech.noRemarks')}</Text>
          ) : null}

          <View style={styles.criteria}>
            {prompt.marks.map(mark => {
              const criterion = speech.criteria.find(c => c.id === mark.criterionId);
              if (criterion === undefined) return null;
              return (
                <Text key={mark.criterionId} style={styles.note}>
                  {t(
                    criterion.weight === 2
                      ? 'exerciseRunner.selfReview.speech.criterionTwice'
                      : 'exerciseRunner.selfReview.speech.criterion',
                    { name: criterion.name, mark: mark.mark },
                  )}
                </Text>
              );
            })}
            {example !== null ? (
              <QuietButton
                label={t('exerciseRunner.selfReview.speech.example')}
                expanded={exampleShown}
                onPress={() => setExampleShown(v => !v)}
              />
            ) : null}
          </View>
          {exampleShown && example !== null ? <Text style={styles.heard}>{example}</Text> : null}
        </View>
      ) : null}

      <QuietButton
        testID={`toggle-${prompt.itemId}`}
        label={
          open ? t('exerciseRunner.selfReview.speech.collapse') : t('exerciseRunner.selfReview.speech.expand')
        }
        expanded={open}
        onPress={() => setOpen(v => !v)}
      />
    </View>
  );
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    card: {
      gap: 10,
      padding: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.neutral800,
      backgroundColor: colors.surface,
    },
    head: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
    aiLabel: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: colors.accentBase,
    },
    title: { fontSize: 15, fontWeight: '600', color: colors.text },
    body: { fontSize: 14, lineHeight: 20, color: colors.text },
    summary: { fontSize: 15, lineHeight: 22, color: colors.text },
    strong: { fontWeight: '600', color: colors.text, fontSize: 14 },
    note: { fontSize: 12.5, lineHeight: 18, color: colors.neutral400 },
    label: { fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.neutral400 },
    heard: { fontSize: 16, lineHeight: 25, color: colors.text },
    unsure: { textDecorationLine: 'underline', textDecorationStyle: 'dotted', color: colors.neutral400 },
    struck: { textDecorationLine: 'line-through', textDecorationColor: colors.danger },
    remark: {
      gap: 4,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.neutral800,
    },
    criteria: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16 },
    redo: {
      alignSelf: 'flex-start',
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 18,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.neutral700,
    },
    redoFilled: { borderColor: colors.accentBase, backgroundColor: colors.accentBase },
    redoText: { fontSize: 14, fontWeight: '600', color: colors.text },
    redoTextFilled: { color: colors.bg },
  });
