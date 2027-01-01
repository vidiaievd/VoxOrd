import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  getAttemptKey,
  sendSelfRating,
  SELF_RATINGS,
  type AdvisoryRemark,
  type AdvisoryReview,
  type AttemptKey,
  type SelfRating,
} from '../../api/learnerKey';
import { getSpeechTaskNames } from '../../api/speechTasks';
import { Icon } from '../../components/ui';
import { useOnFreeOwnPlan } from '../../hooks/useOnFreeOwnPlan';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { closePlusHint, takePlusHint } from '../../store/plusHintStore';
import { ColorScheme } from '../../theme/colors';
import { AiReviewBody } from './AiReviewPanel';
import { LearnerKeyPanel } from './LearnerKeyPanel';
import { renewalDate } from '../SoundSessionScreen/soundSessionLogic';
import { DisputeProblem, RemarkDispute, SpeechMarkBox, useDispute, type Dispute } from './advisoryRows';
import { anyReviewed, SpeechNotMadeOut, SpeechReviewCards, type SpeechScreen } from './SpeechReview';

/** How often the attempt is read again while a model's advisory review is on its way. */
export const ADVISORY_POLL_MS = 3000;
/**
 * When the screen stops asking: the engine itself reads a review still pending after ten
 * minutes as `unavailable`, so a minute beyond that the answer is settled either way.
 */
export const ADVISORY_POLL_LIMIT_MS = 11 * 60 * 1000;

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
  /** The answer is written into the work above (`error_correction`): not repeated, but it is there. */
  keyInPlace?: boolean;
  /**
   * A monologue or a dialogue (plan 104): what the screen knows of its prompts, so the review is
   * drawn prompt by prompt. Absent for every text work and for a passage read aloud.
   */
  speech?: SpeechScreen;
}

/**
 * The end of free-form work for the learner (platform plan 91, step 1a.5; the web's
 * `WorkOutcome`): the author's answer under the work — after a verdict and, where nobody reviews
 * it (`NO_REVIEWER`), with the three buttons of the learner's own rating, which go to spaced
 * repetition only.
 *
 * Draws nothing while the key is read, when the read fails (offline included) or for work kept
 * on the phone: the card around it already says where the work went.
 *
 * A learner whose plan has `ai.review_advisory` (platform plan 91, 1.8-91) gets a model's review
 * of the same work above the buttons: «AI is reading…», then the remarks and the rating the
 * model suggests, highlighted among the three. The choice stays the learner's — nothing is
 * chosen for them, and the buttons work while the model still reads or when its review never
 * comes. Work handed in offline gets its review once the hand-in reaches the server.
 */
export function WorkOutcome({ exerciseId, attemptId, revision, showKey = true, keyInPlace = false, speech }: WorkOutcomeProps) {
  const [read, setRead] = useState<AttemptKey | null>(null);
  const [rating, setRating] = useState<SelfRating | null>(null);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    /** Whether the last answer read had a review on its way — a failed re-read keeps asking only then. */
    let pending = false;
    // A re-read keeps the previous answer on screen until the new one lands; a model's review
    // still on its way is asked about again until it is in (or the engine gives up on it).
    const load = () => {
      getAttemptKey(exerciseId, attemptId)
        .then(answer => {
          if (!live || answer === null) return;
          setRead(answer);
          // A rating given on this screen stands; a re-read only fills one in.
          setRating(prev => prev ?? answer.selfRating);
          pending = answer.advisory?.status === 'pending';
        })
        .catch(() => undefined)
        .then(() => {
          if (!live || !pending) return;
          if (Date.now() - startedAt >= ADVISORY_POLL_LIMIT_MS) return;
          timer = setTimeout(load, ADVISORY_POLL_MS);
        });
    };
    load();
    return () => {
      live = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [exerciseId, attemptId, revision]);

  const dispute = useDispute(exerciseId, attemptId, review =>
    setRead(prev => (prev === null ? prev : { ...prev, advisory: review })),
  );
  const selfRated = read?.status === 'NO_REVIEWER';
  const review = selfRated ? read?.advisory ?? null : null;
  const names = useSpeechTaskNames(
    review !== null && review.speechMarks.length > 0 ? speech?.language ?? 'nb' : null,
  );
  const spoken = speech !== undefined && review?.status === 'ready' ? review.speech : null;
  const cards = anyReviewed(spoken);

  // What the review draws itself, so the screen around it does not repeat it.
  const onShown = speech?.onShown;
  const redoShown = spoken !== null && (!cards || spoken.prompts.some(p => p.status === 'unclear'));
  useEffect(() => {
    onShown?.({ takes: cards, redo: redoShown });
  }, [cards, redoShown, onShown]);

  if (read === null) return null;
  const keyShown = showKey && !keyInPlace && read.key !== null;
  if (!keyShown && !selfRated) return null;
  const advisory = review;
  const rated = rating !== null;
  const suggested = advisory?.status === 'ready' ? advisory.suggestedRating : null;

  return (
    <View style={{ marginTop: 16, gap: 14 }}>
      {advisory !== null ? (
        speech !== undefined && spoken !== null && cards ? (
          <SpeechReviewCards
            advisory={advisory}
            speech={spoken}
            screen={speech}
            examples={read.key !== null && 'prompts' in read.key ? read.key.prompts : []}
            names={names}
            rated={rated}
            dispute={dispute}
          />
        ) : spoken !== null ? (
          <SpeechNotMadeOut onRedo={speech?.onRedo} />
        ) : (
          <AdvisoryPanel
            advisory={advisory}
            templateCode={read.templateCode ?? ''}
            criteria={read.criteria ?? new Map()}
            spoken={speech !== undefined}
            names={names}
            rated={rated}
            dispute={dispute}
          />
        )
      ) : null}
      {/* The cards carry each prompt's example themselves. */}
      {keyShown && !cards && read.key !== null ? (
        <LearnerKeyPanel learnerKey={read.key} showRubric={selfRated} />
      ) : null}
      {selfRated ? (
        <SelfRatingCard
          exerciseId={exerciseId}
          attemptId={attemptId}
          rating={rating}
          hasKey={keyShown || keyInPlace}
          suggested={suggested}
          bringsRules={advisory?.remarks.some(r => !r.disputed) === true}
          onRated={setRating}
        />
      ) : null}
      {/* The advisory key is a paid one: no line about Plus beside its review. */}
      {selfRated && advisory === null ? <PlusHint attemptId={attemptId} /> : null}
    </View>
  );
}

/**
 * Task key → its name in the learner's language, asked only when there is a mark to name
 * (`language` null otherwise). A failed read leaves the names empty; the marks still show.
 */
function useSpeechTaskNames(language: string | null): ReadonlyMap<string, string> {
  const { language: locale } = useTranslation();
  const [names, setNames] = useState<ReadonlyMap<string, string>>(NO_NAMES);

  useEffect(() => {
    if (language === null) return;
    let live = true;
    getSpeechTaskNames(language, locale).then(
      found => live && setNames(found),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [language, locale]);

  return names;
}

const NO_NAMES: ReadonlyMap<string, string> = new Map();

/**
 * The model's advisory review, labelled as AI's from the first frame: reading, the review, or
 * one line that it is not coming. A live answer that was made out is drawn prompt by prompt
 * instead (`SpeechReviewCards`).
 */
function AdvisoryPanel({
  advisory,
  templateCode,
  criteria,
  spoken,
  names,
  rated,
  dispute,
}: {
  advisory: AdvisoryReview;
  templateCode: string;
  criteria: Map<string, string>;
  /** A live answer: the machine listens rather than reads. */
  spoken: boolean;
  names: ReadonlyMap<string, string>;
  rated: boolean;
  dispute: Dispute;
}) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  if (advisory.status === 'unavailable' && advisory.availableAt !== null) {
    return (
      <View style={styles.spent} accessibilityLiveRegion="polite">
        <Text style={styles.ask}>{t('exerciseRunner.selfReview.speech.spentTitle')}</Text>
        <Text style={styles.summary}>
          {t('exerciseRunner.selfReview.speech.spentBody', { date: renewalDate(new Date(advisory.availableAt), language) })}
        </Text>
      </View>
    );
  }

  if (advisory.status === 'unavailable') {
    return (
      <Text style={styles.note} accessibilityLiveRegion="polite">
        {t('exerciseRunner.selfReview.advisory.unavailable')}
      </Text>
    );
  }

  return (
    <View
      style={styles.advisory}
      accessibilityLabel={t('exerciseRunner.selfReview.advisory.label')}
      testID="advisory-panel"
    >
      <Text style={styles.advisoryLabel}>✦ {t('exerciseRunner.selfReview.advisory.label')}</Text>
      {advisory.status === 'pending' ? (
        <View style={styles.readingRow}>
          <ActivityIndicator size="small" color={colors.accentBase} />
          <Text style={[styles.note, { flex: 1 }]} accessibilityLiveRegion="polite">
            {spoken
              ? t('exerciseRunner.selfReview.speech.listening')
              : t('exerciseRunner.selfReview.advisory.reading')}
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.caveat}>{t('exerciseRunner.selfReview.advisory.caveat')}</Text>
          {advisory.comment !== null ? <Text style={styles.summary}>{advisory.comment}</Text> : null}
          {advisory.speechMarks.map(mark => (
            <SpeechMarkBox key={mark.index} mark={mark} name={names.get(mark.taskKey) ?? null} dispute={dispute} />
          ))}
          <AiReviewBody
            items={advisory.remarks}
            marks={advisory.marks}
            templateCode={templateCode}
            criteria={criteria}
            // The body hands back the very rows it was given.
            remarkFooter={remark => (
              <RemarkDispute remark={remark as AdvisoryRemark} rated={rated} spoken={false} dispute={dispute} />
            )}
          />
          <DisputeProblem dispute={dispute} />
        </>
      )}
    </View>
  );
}

function SelfRatingCard({
  exerciseId,
  attemptId,
  rating,
  hasKey,
  suggested,
  bringsRules,
  onRated,
}: {
  exerciseId: string;
  attemptId: string;
  rating: SelfRating | null;
  hasKey: boolean;
  /** The rating a model's ready advisory review suggests; highlighted, never chosen for them. */
  suggested: SelfRating | null;
  /** The review has remarks whose rules the rating will bring back sooner (plan 104). */
  bringsRules: boolean;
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
        {suggested !== null && suggested !== rating
          ? ` ${t('exerciseRunner.selfReview.advisory.ratedOther', { rating: labelOf(suggested) })}`
          : ''}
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
        {suggested !== null
          ? t('exerciseRunner.selfReview.advisory.ask')
          : hasKey
          ? t('exerciseRunner.selfReview.askWithKey')
          : t('exerciseRunner.selfReview.askWithoutKey')}
      </Text>
      <Text style={styles.note}>
        {suggested !== null
          ? t('exerciseRunner.selfReview.advisory.askWhy', { rating: labelOf(suggested) })
          : t('exerciseRunner.selfReview.askWhy')}
        {bringsRules ? ` ${t('exerciseRunner.selfReview.speech.rulesSooner')}` : ''}
      </Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {SELF_RATINGS.map(choice => {
          const off = (busy !== null && busy !== choice) || problem === 'closed';
          const highlighted = choice === suggested;
          return (
            <TouchableOpacity
              key={choice}
              testID={highlighted ? 'self-rating-suggested' : undefined}
              style={[
                styles.choice,
                choice === 'GOOD' && styles.choiceGood,
                highlighted && styles.choiceSuggested,
                off && styles.choiceOff,
              ]}
              disabled={busy !== null || problem === 'closed'}
              onPress={() => void rate(choice)}
              accessibilityRole="button"
              accessibilityLabel={
                highlighted
                  ? `${labelOf(choice)} — ${t('exerciseRunner.selfReview.advisory.suggested')}`
                  : labelOf(choice)
              }
            >
              {busy === choice ? (
                <ActivityIndicator size="small" color={colors.accentBase} />
              ) : (
                <Text
                  style={[
                    styles.choiceText,
                    (choice === 'GOOD' || highlighted) && styles.choiceTextGood,
                  ]}
                >
                  {highlighted ? `✦ ${labelOf(choice)}` : labelOf(choice)}
                </Text>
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
    choiceSuggested: { borderColor: colors.accentBase, borderWidth: 2.5, backgroundColor: colors.surface },
    spent: {
      gap: 6,
      padding: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.neutral800,
      backgroundColor: colors.surface,
    },
    advisory: {
      borderRadius: 14,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.accentBase,
      backgroundColor: colors.surface,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 10,
    },
    advisoryLabel: {
      fontSize: 12,
      fontWeight: '500',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: colors.accentBase,
    },
    caveat: { fontSize: 12.5, lineHeight: 17, color: colors.neutral400, marginTop: -4 },
    summary: { fontSize: 15, lineHeight: 22, color: colors.text },
    readingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    choiceOff: { opacity: 0.5 },
    choiceText: { fontSize: 15, fontWeight: '500', color: colors.text },
    choiceTextGood: { color: colors.accentBase },
    hintRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    hint: { fontSize: 12, color: colors.neutral500 },
  });
