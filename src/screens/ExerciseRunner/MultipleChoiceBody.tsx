import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { findOpenAttempt } from '../../api/exercises';
import { AnswerState, answerTone, Icon } from '../../components/ui';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';
import { useExerciseAudio } from '../../hooks/useExerciseAudio';
import {
  AudioGateScreen,
  AudioLockNote,
  AudioSegmentButton,
  AudioTranscript,
  ExerciseAudioPlayer,
} from './audio';
import type { AudioTranscript as AudioTranscriptWords } from '../../api/exercises';
import type { ExerciseBodyProps } from './ExerciseBody';
import { MultipleChoiceLegacyBody } from './MultipleChoiceLegacyBody';
import {
  buildMultipleChoiceSubmission,
  isMultipleChoiceDocument,
  optionLetter,
  readMultipleChoiceResult,
  readMultipleChoiceSet,
  resumeMultipleChoice,
  type MultipleChoiceResult,
  type MultipleChoiceSet as Set,
} from './templates/multipleChoice';
import { stepSendError } from './errorMessage';

/**
 * `multiple_choice` — a set of questions, answered one at a time, each with its own budget
 * of tries.
 *
 * Two document shapes reach this body and the shape decides which one runs, exactly as on
 * the server (`MultipleChoiceValidator`): a document with `questions[]` is the plan 53
 * form and is played by `MultipleChoiceSet` below, anything else is one of the 121
 * exercises still written as a single question and goes to `MultipleChoiceLegacyBody`,
 * untouched. Dispatching on the document rather than on a version field is deliberate —
 * those 121 were written before any version existed, so a field could only ever be absent
 * there.
 */
export function MultipleChoiceBody(props: ExerciseBodyProps) {
  const { display, onAnswerChange } = props;
  // Read once per document, not once per render: the set is what the resuming effect
  // below watches, and a fresh object every render would ask the server what is already
  // on the attempt every time anything on this screen changed.
  const set = useMemo(
    () => (isMultipleChoiceDocument(display.content) ? readMultipleChoiceSet(display.content) : null),
    [display.content],
  );

  if (!isMultipleChoiceDocument(display.content)) {
    return <MultipleChoiceLegacyBody {...props} />;
  }
  if (set === null) {
    return <UnreadableSet onAnswerChange={onAnswerChange} />;
  }
  return <MultipleChoiceSet {...props} set={set} />;
}

/**
 * What is shown when a new-form document is not the student projection — a server old
 * enough to hand the answer key over with the questions.
 *
 * Refusing is the point (`readMultipleChoiceSet`). Stripping the key here would leave a
 * runner that works, an exercise whose second try and 50/50 are decoration, and nothing
 * on any screen to say the key was ever sent (plan 53 §6.3).
 */
function UnreadableSet({ onAnswerChange }: Pick<ExerciseBodyProps, 'onAnswerChange'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  useEffect(() => {
    onAnswerChange(null, false);
  }, [onAnswerChange]);

  return (
    <View style={styles.notice}>
      <Text style={styles.noticeTitle}>{t('exerciseRunner.multipleChoice.unavailable')}</Text>
      <Text style={styles.noticeDesc}>{t('exerciseRunner.multipleChoice.unavailableDesc')}</Text>
    </View>
  );
}

/**
 * Where the runner is — README "Screen 2", the state machine of the set.
 *
 * `picking` and `judged` belong to the question, `done` to the set. The handoff's fourth
 * name, `closed`, is not a phase here but a field on the verdict: the server decides when
 * a question is finished, because that decision is the attempt budget and the budget is
 * the score (plan 53 §3.3).
 */
type Phase = 'picking' | 'judged' | 'done';

/** The six visual states of an option — README "Option visual states". */
type OptionState = 'default' | 'sel' | 'ok' | 'bad' | 'key' | 'gone';

/**
 * The student's side of the set: pick, hand the pick in, read what comes back, move on.
 *
 * It renders the question and it owns nothing about the outcome. Every verdict on this
 * screen came from the engine, and so did the order the options are in — a device that
 * knew which option was right would make the second try and the 50/50 into decoration,
 * which is the whole reason the key stays on the server (plan 53 §3.2, §3.4).
 *
 * How it meets the runner shell: each pick is a call onto the attempt (`answerQuestion`),
 * which opens that attempt on the first one; «Finish the set» on the last question closes
 * the attempt itself (`checkTable` → `finishTable`, as `short_answer` does). Every stage's
 * button is the runner's footer (`setFooterAction`): with the question's own Check in the
 * body and the shell's Check — dead until the set was done — in the footer, the screen
 * showed two «Проверить» and the set took two presses to hand in (OQ-S3 live check,
 * session 10). The aggregate is empty on purpose — the engine rebuilds the list from the picks it recorded,
 * because which try a question was taken on *is* the score (plan 53 §5).
 */
function MultipleChoiceSet({
  display,
  disabled,
  onAnswerChange,
  answerQuestion,
  checkTable,
  finishTable,
  setFooterAction,
  set,
}: ExerciseBodyProps & { set: Set }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('picking');
  const [result, setResult] = useState<MultipleChoiceResult | null>(null);
  /** Which try the open question is on. Held here because a retry clears the verdict. */
  const [attempt, setAttempt] = useState(1);
  /** What the 50/50 has taken away on the open question; survives «Prøv igjen». */
  const [eliminated, setEliminated] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The closing submit is in flight. */
  const [handingIn, setHandingIn] = useState(false);
  /** True until the server has been asked what is already on the attempt. */
  const [resuming, setResuming] = useState(true);
  /**
   * The listening layer, if this set has one — plan 56 phase 7.
   *
   * One engine for the whole set, not one per question: the allowance, the gate and the
   * playthrough belong to the exercise, and an engine per question would hand out one
   * listen per question (INTEGRATION.md). It reads the document the projection dealt, so
   * a set without audio gets a switched-off block and nothing renders.
   */
  const audio = useExerciseAudio(display.content);
  /**
   * The listen-first screen has been passed. State of the body rather than of the engine:
   * it is about this reading of the set, and it is entered once (BEHAVIOR §4).
   */
  const [entered, setEntered] = useState(false);
  /** The clip's words, once the last verdict has earned them (plan 56 §3.3). */
  const [transcript, setTranscript] = useState<AudioTranscriptWords | null>(null);

  const settings = set.settings;
  const audioOn = audio.audio.enabled;
  // Reaches every control the type owns by extending the expressions that were already
  // there. A second lock mechanism is how the two drift apart (INTEGRATION.md).
  const locked = audioOn && audio.gated;
  const total = set.questions.length;
  const question = set.questions[index];
  const last = index + 1 >= total;

  /**
   * Pick the set up where it was left.
   *
   * The attempt is read, never started: opening an exercise and leaving must still create
   * nothing. Nothing open, or nothing picked, and the set plays from the top — which is
   * also what a failed read gives, since losing the network on the way in must not cost
   * the exercise.
   */
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const open = await findOpenAttempt(display.id);
      if (cancelled) return;

      const picks = open?.pickedOptions ?? [];
      if (picks.length > 0) {
        const from = resumeMultipleChoice(set, picks);
        setScore(from.score);
        setIndex(from.index);
        setAttempt(from.attempt);
        setEliminated(from.eliminated);
        if (from.allClosed) {
          // Every question is finished and the attempt was never closed: handing it in is
          // all that is left, so the set arrives on its completion screen with «Hand in».
          setPhase('done');
          onAnswerChange(buildMultipleChoiceSubmission(), true);
        }
      }

      setResuming(false);
    })();

    return () => {
      cancelled = true;
    };
    // The set and the exercise are what this reads; the rest is written, not read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [display.id, set]);

  // Nothing to check until the set is finished: the footer's button closes it, and it
  // must not be able to close a set that is still being answered.
  useEffect(() => {
    if (phase !== 'done') onAnswerChange(null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, index]);

  /**
   * Hand one pick in, or ask to be shown the answer.
   *
   * The verdict decides everything that follows, including whether the question is over:
   * `closed` is the server's word, not a count kept here. What is kept here is the running
   * score, and only because the completion card shows it before the set is submitted —
   * the score that counts is recomputed by the engine from the attempt.
   */
  const send = useCallback(
    async (optionId: string | null, reveal = false) => {
      if (!question || sending) return;
      setSending(true);
      setError(null);
      try {
        const response = await answerQuestion(question.id, { optionId, ...(reveal ? { reveal: true } : {}) });
        const verdict = readMultipleChoiceResult(response.result);
        if (verdict === null) {
          // The pick is in — it was the reply that could not be read. Saying so is better
          // than inventing a state: an invented `closed` would either strand the learner
          // on a finished question or offer a try the engine will refuse.
          setError(t('exerciseRunner.multipleChoice.sendFailed'));
          return;
        }
        setResult(verdict);
        setPicked(verdict.optionId === '' ? null : verdict.optionId);
        setAttempt(verdict.attempt);
        if (verdict.eliminated) setEliminated(verdict.eliminated);
        if (verdict.correct && verdict.attempt === 1) setScore(n => n + 1);
        // The last question closed, so the clip has nothing left to give away and the
        // engine hands over what it said (plan 56 §3.3).
        if (response.audioTranscript) setTranscript(response.audioTranscript);
        setPhase('judged');
      } catch (e) {
        // A refusal the engine will keep making (this question is closed, the attempt is
        // over) reads the same to the learner as a lost connection — but only one of them
        // is worth pressing the button again for, so they are told apart.
        setError(stepSendError(e, t, 'exerciseRunner.multipleChoice'));
      } finally {
        setSending(false);
      }
    },
    [answerQuestion, question, sending, t],
  );

  const judged = phase === 'judged' && result !== null;
  const closed = judged && result.closed;
  const wrongWithTriesLeft = judged && !result.correct && !result.closed;

  /**
   * Tap an option.
   *
   * Under `instant` the tap is the hand-in. Otherwise it only arms Check, and a tap while
   * a wrong pick is still open re-arms it: the judgement is dropped and the pick changes,
   * which is the handoff's "re-picking clears the judgement" rule. The try is not spent by
   * that — only «Prøv igjen» spends one.
   */
  const pick = (optionId: string) => {
    if (closed || disabled || sending || locked) return;
    if (settings.instant) {
      setPicked(optionId);
      send(optionId);
      return;
    }
    if (judged) {
      setResult(null);
      setPhase('picking');
    }
    setPicked(optionId);
  };

  const retryQuestion = useCallback(() => {
    setResult(null);
    setPicked(null);
    setAttempt(n => n + 1);
    setPhase('picking');
  }, []);

  /**
   * Close the attempt. The aggregate is empty — the engine scores the picks it recorded — so
   * this can be pressed again after a failure without anything to rebuild. A refusal stays on
   * the completion screen with «Hand in» for another go.
   */
  const handIn = useCallback(async () => {
    if (handingIn) return;
    setHandingIn(true);
    setError(null);
    try {
      finishTable(await checkTable(buildMultipleChoiceSubmission()));
    } catch (e) {
      setError(stepSendError(e, t, 'exerciseRunner.multipleChoice', null));
    } finally {
      setHandingIn(false);
    }
  }, [checkTable, finishTable, handingIn, t]);

  const next = useCallback(() => {
    setResult(null);
    setPicked(null);
    setAttempt(1);
    setEliminated([]);
    setError(null);

    if (!last) {
      setIndex(i => i + 1);
      setPhase('picking');
      return;
    }
    // The set is answered: «Finish the set» hands it in, one press.
    setPhase('done');
    onAnswerChange(buildMultipleChoiceSubmission(), true);
    handIn();
  }, [handIn, last, onAnswerChange]);

  const gateShown =
    phase !== 'done' && audioOn && audio.audio.settings.layout === 'gate' && !entered;

  /*
    The footer is the stage's one button. Nothing while the body is locked, loading or behind
    the listen-first screen — the shell keeps its own footer then — and nothing once the runner
    holds the verdict: its Continue takes the footer.
  */
  useEffect(() => {
    if (!setFooterAction) return;
    if (disabled || resuming || total === 0 || gateShown) {
      setFooterAction(null);
    } else if (phase === 'done') {
      setFooterAction({
        label: t('exerciseRunner.multipleChoice.handIn'),
        onPress: handIn,
        busy: handingIn,
        error,
      });
    } else if (closed) {
      setFooterAction({
        label: last
          ? t('exerciseRunner.multipleChoice.finish')
          : t('exerciseRunner.multipleChoice.next'),
        onPress: next,
      });
    } else if (wrongWithTriesLeft) {
      setFooterAction({
        label: t('exerciseRunner.multipleChoice.tryAgain'),
        onPress: retryQuestion,
        disabled: sending,
        secondary: {
          label: t('exerciseRunner.multipleChoice.showAnswer'),
          onPress: () => send(null, true),
          disabled: sending,
        },
      });
    } else if (settings.instant) {
      // The tap on an option is the hand-in; the footer only says so.
      setFooterAction({
        label: t('exerciseRunner.multipleChoice.tapAnswer'),
        onPress: () => undefined,
        disabled: true,
        busy: sending,
      });
    } else {
      setFooterAction({
        label: t('exerciseRunner.multipleChoice.check'),
        onPress: () => send(picked),
        disabled: picked === null || locked,
        busy: sending,
      });
    }
  }, [
    setFooterAction,
    disabled,
    resuming,
    total,
    gateShown,
    phase,
    closed,
    wrongWithTriesLeft,
    last,
    settings.instant,
    picked,
    locked,
    sending,
    handingIn,
    error,
    handIn,
    next,
    retryQuestion,
    send,
    t,
  ]);

  useEffect(() => () => setFooterAction?.(null), [setFooterAction]);

  if (resuming) {
    return (
      <View style={styles.notice}>
        <ActivityIndicator />
      </View>
    );
  }

  if (total === 0) {
    return (
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>{t('exerciseRunner.multipleChoice.empty')}</Text>
        <Text style={styles.noticeDesc}>{t('exerciseRunner.multipleChoice.emptyDesc')}</Text>
      </View>
    );
  }

  if (phase === 'done') {
    return (
      <View style={styles.done}>
        <View style={styles.doneEmoji}>
          <Icon name="CheckCircle" size={34} color={colors.accent300} />
        </View>
        <Text style={styles.doneTitle}>{t('exerciseRunner.multipleChoice.doneTitle')}</Text>
        <Text style={styles.doneScore}>
          {t('exerciseRunner.multipleChoice.doneScore', { score, total })}
        </Text>
      </View>
    );
  }

  /*
    `layout: 'gate'` fills the body with the listen-first screen instead of the items.
    After the last question it is a finished set rather than a clip to hear again, so the
    `done` screen above wins — which is why this stands below it.
  */
  if (gateShown) {
    return (
      <AudioGateScreen
        eng={audio}
        interactive={!disabled}
        onStart={() => setEntered(true)}
        task={display.instructions?.[0]?.instructionText ?? set.instruction}
      />
    );
  }

  if (!question) return null;

  /**
   * What this option looks like right now.
   *
   * The one rule worth stating: `key` is reachable only from `result.keyOptionId`, and the
   * server sends that only once the question is closed. There is no branch here that could
   * reveal the answer early, because there is nothing here that knows it.
   */
  const stateOf = (optionId: string): OptionState => {
    if (eliminated.includes(optionId)) return 'gone';
    if (!judged) return picked === optionId ? 'sel' : 'default';
    if (optionId === result.optionId && result.optionId !== '') {
      return result.correct ? 'ok' : 'bad';
    }
    if (optionId === result.keyOptionId) return 'key';
    return 'default';
  };

  // The bar counts the question as done the moment it closes, so the last one fills it
  // rather than leaving the set looking unfinished.
  const filled = (index + (closed ? 1 : 0)) / total;
  const instruction = display.instructions?.[0]?.instructionText ?? set.instruction;

  return (
    <View>
      {settings.progress ? (
        <View style={styles.progressRow}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${filled * 100}%` }]} />
          </View>
          <Text style={styles.progressLabel}>
            {t('exerciseRunner.multipleChoice.position', { n: index + 1, total })}
          </Text>
        </View>
      ) : null}

      {/* The reader's own instruction wins where there is one: it is translated per
          learner, while the projection carries the author's, in the language being
          learned. One or the other, never both above every question (plan 53 §5). */}
      {instruction.trim() !== '' ? <Text style={styles.instruction}>{instruction}</Text> : null}

      {audioOn ? (
        <View style={styles.audio}>
          <ExerciseAudioPlayer eng={audio} interactive={!disabled} />
          {locked ? (
            <AudioLockNote itemNoun={t('exerciseRunner.audio.itemNoun.questions')} />
          ) : null}
        </View>
      ) : null}

      {/* `grammar`, `vocab`, `reading`. A `listening` transcript is the author's own and
          the projection never sends it (plan 53 §3.8). */}
      {question.context ? <Text style={styles.context}>{question.context}</Text> : null}

      <Text style={styles.stem}>{question.stem}</Text>

      {audioOn ? (
        <AudioSegmentButton
          eng={audio}
          segment={audio.segments[question.id] ?? null}
          disabled={disabled || locked}
        />
      ) : null}

      {/* Always a list. The handoff offers a two-column `grid` on wide screens and
          collapses it under 560px — which is every phone, so `settings.layout` has
          nothing to change here. */}
      <View>
        {question.options.map((option, i) => {
          const state = stateOf(option.id);
          const tone = toneFor(state, colors);
          const gone = state === 'gone';

          return (
            <TouchableOpacity
              key={option.id}
              style={[
                styles.option,
                {
                  borderColor: tone.border,
                  backgroundColor: tone.bg,
                },
                state === 'key' && styles.optionRevealed,
                gone && styles.optionGone,
              ]}
              onPress={() => pick(option.id)}
              disabled={gone || closed || disabled || sending || locked}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityLabel={option.text}
              accessibilityState={{
                checked: picked === option.id,
                selected: picked === option.id,
                disabled: gone || closed || disabled || locked,
              }}
            >
              {settings.letters ? (
                <Text
                  style={[
                    styles.letter,
                    {
                      borderColor: tone.border,
                      backgroundColor: state === 'sel' ? tone.border : colors.surface,
                      color: state === 'sel' ? colors.bg : tone.fg,
                    },
                  ]}
                >
                  {optionLetter(i)}
                </Text>
              ) : (
                <View
                  style={[
                    styles.bullet,
                    { borderColor: tone.border },
                    state === 'sel' && styles.bulletFilled,
                  ]}
                />
              )}
              {/* Colour is never the only signal: an eliminated option is struck through
                  as well as dimmed, and a judged one carries its own mark. */}
              <Text style={[styles.optionText, { color: tone.fg }, gone && styles.optionTextGone]}>
                {option.text}
              </Text>
              {state === 'ok' || state === 'key' ? (
                <View style={styles.mark}>
                  <Icon name="Check" size={18} color={colors.accent300} />
                </View>
              ) : null}
              {state === 'bad' ? (
                <View style={styles.mark}>
                  <Icon name="X" size={18} color={colors.neutral400} />
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {judged ? <Feedback result={result} colors={colors} /> : null}

      {audioOn ? (
        <AudioTranscript
          audio={audio.audio}
          revealed={transcript !== null}
          delivered={transcript}
        />
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {/* The counter belongs to the verdict: it says which try was just judged, and it
          goes away with «Prøv igjen» along with everything else that was judged. */}
      {judged ? (
        <Text style={styles.attempt}>
          {t('exerciseRunner.multipleChoice.attempt', { n: attempt })}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The block under the options — README "Feedback block".
 *
 * What it can say is decided entirely by what the server sent. `why` arrives only with a
 * closed question; `optionWhy` only when the author asked for rebuttals and wrote one for
 * the option that was picked. Neither is defaulted here: the generic line stands in when a
 * wrong pick has nothing written against it, and nothing stands in for a rule that was
 * withheld — a rule not sent is a question not finished.
 */
function Feedback({ result, colors }: { result: MultipleChoiceResult; colors: ColorScheme }) {
  const { t } = useTranslation();
  const styles = makeStyles(colors);

  const tone = result.correct ? colors.accentBase : colors.neutral700;
  const mark = result.correct ? 'CheckCircle' : 'Info';
  const generic = !result.correct && !result.optionWhy && !result.why;

  return (
    <View style={[styles.feedback, { borderColor: tone }]}>
      <View style={styles.feedbackMark}>
        <Icon name={mark} size={18} color={colors.accent300} />
      </View>
      <View style={styles.feedbackBody}>
        {result.correct ? (
          <Text style={styles.feedbackTitle}>
            {t('exerciseRunner.multipleChoice.right')}
          </Text>
        ) : null}
        {result.optionWhy ? <Text style={styles.feedbackText}>{result.optionWhy}</Text> : null}
        {generic ? (
          <Text style={styles.feedbackText}>{t('exerciseRunner.multipleChoice.generic')}</Text>
        ) : null}
        {result.why ? <Text style={styles.feedbackText}>{result.why}</Text> : null}
      </View>
    </View>
  );
}

/** README "Option visual states", on the shared answer palette (Courses §8.5). */
function toneFor(
  state: OptionState,
  colors: ColorScheme,
): { border: string; bg: string; fg: string } {
  // The key, shown beside a wrong pick, is outlined rather than filled: it is the answer
  // being shown, not the answer being chosen.
  const as: AnswerState =
    state === 'sel'
      ? 'selected'
      : state === 'ok'
        ? 'right'
        : state === 'bad'
          ? 'wrong'
          : state === 'key'
            ? 'missed'
            : 'idle';
  const tone = answerTone(colors, as);
  return { border: tone.border, bg: tone.bg, fg: tone.fg };
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    audio: {
      marginBottom: 12,
    },
    progressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 14,
    },
    progressTrack: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.neutral800,
      overflow: 'hidden',
      marginRight: 10,
    },
    progressFill: {
      height: '100%',
      borderRadius: 2,
      backgroundColor: colors.accentBase,
    },
    progressLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.neutral500,
    },
    instruction: {
      fontSize: 15,
      color: colors.neutral400,
      marginBottom: 12,
      lineHeight: 21,
    },
    context: {
      fontSize: 14,
      color: colors.neutral400,
      lineHeight: 22,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 12,
      borderLeftWidth: 2,
      borderLeftColor: colors.neutral800,
      backgroundColor: colors.surface,
      borderRadius: 8,
    },
    stem: {
      fontSize: 24,
      color: colors.text,
      marginBottom: 16,
      lineHeight: 36,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      borderRadius: 8,
      paddingVertical: 12,
      paddingHorizontal: 16,
      marginBottom: 10,
      borderWidth: 1,
    },
    letter: {
      width: 26,
      height: 26,
      borderRadius: 8,
      borderWidth: 1,
      textAlign: 'center',
      lineHeight: 24,
      fontSize: 11,
      fontWeight: '500',
      marginRight: 10,
      overflow: 'hidden',
    },
    bullet: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 2,
      marginRight: 10,
    },
    bulletFilled: {
      borderWidth: 6,
    },
    optionRevealed: {
      borderStyle: 'dashed',
    },
    optionGone: {
      opacity: 0.4,
    },
    optionText: {
      flex: 1,
      fontSize: 17,
      color: colors.text,
      lineHeight: 24,
    },
    optionTextGone: {
      textDecorationLine: 'line-through',
    },
    mark: {
      marginLeft: 8,
    },
    feedback: {
      flexDirection: 'row',
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginTop: 4,
      marginBottom: 4,
    },
    feedbackMark: {
      marginRight: 8,
    },
    feedbackBody: {
      flex: 1,
    },
    feedbackTitle: {
      fontSize: 13.5,
      fontWeight: '500',
      color: colors.text,
      marginBottom: 2,
    },
    feedbackText: {
      fontSize: 13.5,
      color: colors.neutral400,
      lineHeight: 20,
    },
    error: {
      fontSize: 12.5,
      color: colors.neutral400,
      marginTop: 10,
    },
    attempt: {
      fontSize: 12,
      color: colors.neutral500,
      textAlign: 'center',
      marginTop: 10,
    },
    done: {
      alignItems: 'center',
      paddingVertical: 36,
      paddingHorizontal: 16,
    },
    doneEmoji: {
      marginBottom: 10,
    },
    doneTitle: {
      fontSize: 17,
      fontWeight: '500',
      color: colors.text,
      marginBottom: 6,
      textAlign: 'center',
    },
    doneScore: {
      fontSize: 13.5,
      color: colors.neutral400,
      textAlign: 'center',
      lineHeight: 20,
    },
    notice: {
      alignItems: 'center',
      paddingVertical: 40,
      paddingHorizontal: 24,
    },
    noticeTitle: {
      fontSize: 16,
      fontWeight: '500',
      color: colors.text,
      textAlign: 'center',
      marginBottom: 6,
    },
    noticeDesc: {
      fontSize: 13,
      color: colors.neutral500,
      textAlign: 'center',
      lineHeight: 19,
    },
  });
