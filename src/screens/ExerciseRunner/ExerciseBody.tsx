import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';
import type { ExerciseDisplay } from '../../api/types';
import type {
  AnswerQuestionAnswer,
  AnswerQuestionResponse,
  CheckRowResponse,
  SubmitAttemptResponse,
} from '../../api/exercises';
import type { RunnerPhase } from './runnerMachine';
import { MultipleChoiceBody } from './MultipleChoiceBody';
import { FillInBlankBody } from './FillInBlankBody';
import { TranslateBody } from './TranslateBody';
import { MatchPairsBody } from './MatchPairsBody';
import { SentenceSchemaBody } from './SentenceSchemaBody';
import { ShortAnswerBody } from './ShortAnswerBody';
import { WritingTaskBody } from './WritingTaskBody';
import { MultipleChoiceGroupBody } from './MultipleChoiceGroupBody';
import { SortIntoBucketsBody } from './SortIntoBucketsBody';
import { HighlightInTextBody } from './HighlightInTextBody';
import { DictationBody } from './DictationBody';
import { InflectionTableBody } from './InflectionTableBody';
import { ReadAloudBody } from './ReadAloudBody';
import { MinimalPairsBody } from './MinimalPairsBody';
import { InformationTransferBody } from './InformationTransferBody';
import { WordBankGapFillBody } from './WordBankGapFillBody';
import { ErrorCorrectionBody } from './ErrorCorrectionBody';
import { TextOrderBody } from './TextOrderBody';
import { TaskInstruction } from './TaskInstruction';

/**
 * Contract every per-template body implements (Phase 4.2+). A body is a
 * controlled component: it reads the template-specific `content` (cast from
 * `display.content` per `templateCode`, mirroring the web reader), renders the
 * answer UI, and reports the current answer + submittability upward via
 * `onAnswerChange`. It never grades — grading is server-side.
 *
 * `disabled` is true whenever the runner is not in the 'answering' phase
 * (checking / feedback), so a body can lock its inputs while a verdict shows.
 */
export interface ExerciseBodyProps {
  display: ExerciseDisplay;
  phase: RunnerPhase;
  disabled: boolean;
  /**
   * The server's verdict once one exists (feedback phase onward), so a body
   * can highlight correctness inline (e.g. which option/blank was right) the
   * way QuizExercise/SpellingExercise do. Null while answering/checking.
   */
  verdict: SubmitAttemptResponse | null;
  /**
   * @param answer opaque, template-specific payload sent verbatim as
   *   `submittedAnswer`.
   * @param canSubmit whether the answer is complete enough to Check.
   */
  onAnswerChange: (answer: unknown, canSubmit: boolean) => void;
  /**
   * Hand in one question of a set that is answered a question at a time, and
   * get the server's verdict for it (`short_answer`, plan 51 §3.3;
   * `multiple_choice`, plan 53 §3.3).
   *
   * The one thing a body may do to the attempt besides describing its answer,
   * and it exists because these templates cannot be checked once. For
   * `short_answer` each answer is final the moment it is given and the phrases
   * it is matched against are the answer itself, so they never reach the
   * device. For `multiple_choice` the key is only an id — but the type is built
   * on dosing it: a second try and a 50/50 offered by a device that already
   * holds the key are decoration, so the pick goes up and `keyOptionId` comes
   * back only once the question is closed.
   *
   * It opens the attempt on first use; the footer's Check then closes that same
   * attempt with one aggregate. What the answer carries — written text, or a
   * picked option — is read on the server according to the attempt's own
   * template, which is why it travels whole rather than as a string.
   *
   * Every other body ignores it and keeps grading where it belongs: nowhere on
   * this side.
   */
  answerQuestion: (
    questionId: string,
    answer: AnswerQuestionAnswer,
  ) => Promise<AnswerQuestionResponse>;
  /**
   * Check one sentence of a `sentence_schema` set and get the server's marks for it
   * (plan 52 §3.3).
   *
   * The second thing a body may do to the attempt, and it exists for the same reason as
   * `answerQuestion`: this template cannot be checked once. Which field a piece belongs in
   * is the answer key, so the marks have to come from the server — and a sentence may be
   * checked as often as the learner likes, because being wrong is a step in solving it
   * rather than a verdict. `reveal` closes the sentence with the answer shown instead, and
   * it scores nothing.
   *
   * It opens the attempt on first use; the footer's Check then closes that same attempt
   * with every board in one aggregate. Every other body ignores it.
   */
  checkRow: (
    rowId: string,
    placement: Record<string, string[]>,
    reveal: boolean,
  ) => Promise<CheckRowResponse>;
  /**
   * Check the whole block and get the server's verdict — a `multiple_choice_group` table
   * (plan 54 §8 Q6, variant D) or a `sort_into_buckets` board (plan 66 §3.1).
   *
   * The third thing a body may do to the attempt, and the first that is the submit
   * itself. These templates are answered and judged as one block, and a retry is a second
   * submit onto the same attempt: the engine reopens the scored attempt, spends one of
   * the author's budget, and doses the key — which parts are wrong on every pass, the
   * right answer and the author's reasons only once the block is closed.
   *
   * The body builds `submittedAnswer` itself, as it does for the footer's Check: its
   * shape is the template's, and the shell never reads it.
   *
   * Because the check *is* the submit, there is no footer Check left to close the item
   * with. The check that closes the block is reported through `finishTable`, which is why
   * these two arrive together. Every other body ignores both and closes through the
   * footer as before.
   */
  checkTable: (submittedAnswer: unknown) => Promise<SubmitAttemptResponse>;
  /** Record the check that closed the block; the runner moves to feedback. */
  finishTable: (verdict: SubmitAttemptResponse) => void;
  /**
   * Open the attempt — or join the one already in progress — and get its id, before anything
   * is handed in (`read_aloud`, plan 70 phase 10).
   *
   * The fourth thing a body may do to the attempt, and the only one that hands in nothing. A
   * spoken answer is uploaded take by take as assets of the attempt it answers, so the attempt
   * has to exist before the first upload; and a phone killed between takes must find the same
   * attempt again, which is why this one joins where the others would be refused with 409.
   * The hand-in then goes through `checkTable` onto this same attempt. Every other body
   * ignores it.
   */
  openAttempt: () => Promise<string>;
  /**
   * Send the next check onto an attempt already checked on an earlier visit, or let go of it with
   * `null` — `word_bank_gap_fill` putting the last board back (platform plan 903).
   */
  adoptAttempt?: (attemptId: string | null) => void;
  /**
   * What the start of that attempt answered as the exercise's content — `read_aloud` reads from
   * it the prompts carried from the try before, which the plain display does not know.
   */
  openedContent?: () => Record<string, unknown> | null;
  /**
   * Keep the unfinished work on the attempt, opening it first (platform plan 91, 1.8-84) — the
   * free-form templates (`writing_task`, `short_answer`) through `useDraftAutosave`. Every other
   * body ignores it.
   */
  saveDraft?: (draftAnswer: unknown) => Promise<void>;
  /**
   * The draft of the attempt in progress this item opened on, as last saved — the body starts
   * from it when it can read it (`templates/draft.ts`). `null` or absent: a fresh answer.
   */
  resumedDraft?: unknown;
  /**
   * Leave the runner for the lesson this exercise was set on — `multiple_choice_group`'s
   * «To the text» in `link` mode (plan 54 Q5).
   *
   * Absent unless the screen that opened the runner knew of one: the exercise itself
   * carries no lesson id, and the unit is what says which text its exercises are about.
   * Every other body ignores it.
   */
  onOpenSourceLesson?: () => void;
  /**
   * Put the body's own button in the runner's footer instead of Check, while answering.
   *
   * The footer is the one place on the screen the keyboard never covers: it sits outside the
   * scroll and rides up with the keyboard. A body whose button lives in its own content had
   * that button pushed out of sight while the learner typed, with the footer's Check — dead
   * until the body was done — the only button left in view. A body that steps through its own
   * stages (`short_answer`: answer, next question, send the set) hands each stage's button
   * here, so there is one button and it is always where the thumb is.
   *
   * `null` gives the footer back to Check. A body that calls this must clear it when it
   * unmounts; one that never calls it keeps the footer it always had.
   */
  setFooterAction?: (action: FooterAction | null) => void;
  /**
   * The school of this course lets its learners rehearse with a model and its plan covers it
   * (platform plan 84): a body whose template has a check before hand-in draws «Check». Only a
   * hint for drawing — the engine refuses the check itself when this is wrong.
   */
  precheckAvailable?: boolean;
  /**
   * The learner studies this course at a school, so handed-in work goes to be read; on their
   * own it is only finished («Done», not «Hand in for review»). Unknown counts as a school.
   */
  schoolLearner?: boolean;
}

/** A body's button in the runner's footer — see `setFooterAction`. */
export interface FooterAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** A request is in flight: the button shows a spinner and does not take presses. */
  busy?: boolean;
  /** A line under the button — what pressing it commits to. */
  note?: string;
  /** Why the last press failed, shown above the button. */
  error?: string | null;
  /**
   * A second, quieter choice under the button — the way past the main one rather than a
   * rival to it (`short_answer`: «Skip» under «Answer», «Send for checking» under «Back to
   * the skipped»).
   */
  secondary?: { label: string; onPress: () => void; disabled?: boolean };
}

/**
 * The templates whose body runs its own checks against the server and closes the item
 * itself, so the shell must not draw a Check button of its own.
 *
 * The reason is structural rather than stylistic: for these the round-by-round check and
 * the closing submit are the same call, so a footer Check under the block's own Check
 * would either be dead or be a second check the engine refuses (plan 54 §8 Q6). The
 * engine's own name for the set is `WHOLE_BOARD_CHECKS` (plan 66 phase 4).
 *
 * `highlight_in_text` (plan 67) is here for the same reason a question at a time: each
 * question is checked by a submit onto the one attempt, and the submit that closes the last
 * question closes the item. `dictation` (plan 68) is the same mechanism a sentence at a time.
 */
const BODY_OWNS_CHECK: ReadonlySet<string> = new Set([
  'multiple_choice_group',
  'sort_into_buckets',
  'highlight_in_text',
  'dictation',
  'inflection_table',
  // Not a check at all: the recordings are handed in to a teacher by the body's own «Lever til
  // læreren», after the takes have uploaded (plan 70 phase 10).
  'read_aloud',
  // Each probe is answered onto the one attempt and the submit that sums the sitting up is the
  // body's own «Se resultatet» (plan 72 phase 9).
  'minimal_pairs',
  // The whole blank is handed in from the body, a check at a time onto the one attempt (plan 73
  // phase 8) — the inflection_table mechanism.
  'information_transfer',
  // A practice attempt is reopened on every check; the item closes on an all-right check or
  // on «Show answers», both drawn by the body.
  'word_bank_gap_fill',
]);

export function bodyOwnsCheck(templateCode: string): boolean {
  return BODY_OWNS_CHECK.has(templateCode);
}

/**
 * Placeholder shown for any template without a body yet. Phase 4.1 ships the
 * runner skeleton with no template bodies; steps 4.2–4.5 replace this per
 * `templateCode`. It reports `canSubmit=false`, so the Check button stays
 * disabled for unimplemented templates.
 */
function UnsupportedTemplateBody({ display, onAnswerChange }: ExerciseBodyProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  React.useEffect(() => {
    onAnswerChange(null, false);
  }, [onAnswerChange]);

  return (
    <View style={styles.placeholder}>
      <Text style={styles.placeholderTitle}>{t('exerciseRunner.unsupportedTemplate')}</Text>
      <Text style={styles.placeholderDesc}>
        {t('exerciseRunner.unsupportedTemplateDesc', { template: display.templateCode })}
      </Text>
    </View>
  );
}

/**
 * Templates whose body has no place for the task, so it is drawn above the body. The legacy forms
 * of `multiple_choice` and `short_answer` draw it themselves, having the same codes as the sets.
 */
const TASK_ABOVE_BODY: ReadonlySet<string> = new Set([
  'fill_in_blank',
  'word_bank_gap_fill',
  'match_pairs',
  'error_correction',
  'translate_to_target',
  'translate_from_target',
  'text_order',
]);

export function ExerciseBody(props: ExerciseBodyProps) {
  return (
    <>
      {TASK_ABOVE_BODY.has(props.display.templateCode) ? (
        <TaskInstruction display={props.display} />
      ) : null}
      <TemplateBody {...props} />
    </>
  );
}

/**
 * Dispatches to the body component for a template. Steps 4.2–4.5 add cases
 * here (multiple_choice, fill_in_blank, translate_*, match_pairs,
 * sentence_schema, short_answer, writing_task, multiple_choice_group,
 * sort_into_buckets, highlight_in_text, dictation, inflection_table, read_aloud); everything else falls
 * through to the placeholder.
 */
function TemplateBody(props: ExerciseBodyProps) {
  switch (props.display.templateCode) {
    case 'multiple_choice':
      return <MultipleChoiceBody {...props} />;
    case 'fill_in_blank':
      return <FillInBlankBody {...props} />;
    case 'translate_to_target':
    case 'translate_from_target':
      return <TranslateBody {...props} />;
    case 'match_pairs':
      return <MatchPairsBody {...props} />;
    case 'sentence_schema':
      return <SentenceSchemaBody {...props} />;
    case 'short_answer':
      return <ShortAnswerBody {...props} />;
    case 'writing_task':
      return <WritingTaskBody {...props} />;
    case 'multiple_choice_group':
      return <MultipleChoiceGroupBody {...props} />;
    case 'sort_into_buckets':
      return <SortIntoBucketsBody {...props} />;
    case 'highlight_in_text':
      return <HighlightInTextBody {...props} />;
    case 'dictation':
      return <DictationBody {...props} />;
    case 'inflection_table':
      return <InflectionTableBody {...props} />;
    case 'read_aloud':
      return <ReadAloudBody {...props} />;
    case 'minimal_pairs':
      return <MinimalPairsBody {...props} />;
    case 'information_transfer':
      return <InformationTransferBody {...props} />;
    case 'word_bank_gap_fill':
      return <WordBankGapFillBody {...props} />;
    case 'error_correction':
      return <ErrorCorrectionBody {...props} />;
    case 'text_order':
      return <TextOrderBody {...props} />;
    default:
      return <UnsupportedTemplateBody {...props} />;
  }
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    placeholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 48,
      paddingHorizontal: 24,
    },
    placeholderTitle: {
      fontSize: 16,
      fontWeight: '500',
      color: colors.text,
      textAlign: 'center',
      marginBottom: 6,
    },
    placeholderDesc: {
      fontSize: 13,
      color: colors.neutral500,
      textAlign: 'center',
      lineHeight: 19,
    },
  });
