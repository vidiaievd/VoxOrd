import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { recentAttempts, revealAnswers, type SubmitAttemptResponse } from '../../api/exercises';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';
import { useExerciseAudio } from '../../hooks/useExerciseAudio';
import type { ExerciseBodyProps } from './ExerciseBody';
import { AudioLockNote, AudioTranscript, ExerciseAudioPlayer } from './audio';
import { HintToggle } from './HintToggle';
import { draftIsNewer, readLocalDraft, useLocalDraft } from './localDraft';
import {
  buildGapFillAnswer,
  draftGapFill,
  freeBankSlots,
  gapFillCanCheck,
  readGapFillTask,
  readGapVerdicts,
  readRevealedGaps,
  restoreGapFill,
  type GapFillGapToken,
  type GapFillSentence,
  type GapKey,
  type GapVerdict,
  type RestoredGapFill,
  type RevealedGap,
} from './templates/wordBankGapFill';

const TAP_MIN = 44;

/**
 * `word_bank_gap_fill` — sentences with gaps, filled from a shared bank or typed, as the web
 * runner plays it (plan 35).
 *
 * The body owns its checks: a practice attempt is reopened on every check, so the learner
 * checks, sees which gaps are right, fixes the others and checks again. «Check» wakes on any
 * change, empty gaps included — wrong and empty ones turn red (platform plan 903, the owner's
 * word; elsewhere the runner draws no red). A right gap locks. Why a word is wrong stays behind
 * «Hint» under its sentence, and the words themselves are never told by a check: «Show answers»
 * asks `/reveal` for them, puts them into the gaps and closes the attempt. The item closes on an
 * all-right check or on a reveal, and only then does the shell's Continue appear.
 *
 * Words not checked yet are kept on the phone, so leaving loses nothing.
 */
export function WordBankGapFillBody({
  display,
  disabled,
  checkTable,
  finishTable,
  openAttempt,
  adoptAttempt,
  setFooterAction,
  verdict: shellVerdict,
}: ExerciseBodyProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  const task = useMemo(() => readGapFillTask(display.content), [display.content]);
  const [values, setValues] = useState<Record<GapKey, string>>({});
  const [selected, setSelected] = useState<GapKey | null>(null);
  /** The last check's verdicts, and the words they were given for. */
  const [verdicts, setVerdicts] = useState<Record<GapKey, GapVerdict>>({});
  const [checkedWords, setCheckedWords] = useState<Record<GapKey, string> | null>(null);
  const [lastResponse, setLastResponse] = useState<SubmitAttemptResponse | null>(null);
  const [revealed, setRevealed] = useState<Record<GapKey, RevealedGap> | null>(null);
  /** The learner has touched the board: nothing is put back over it any more. */
  const touched = useRef(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /*
    The board as it was left: the last check with its marks, and over it the words kept on the
    phone since. Only into an untouched board. The next check goes onto the attempt that check
    was made on (`adoptAttempt`), so words it already marked right are not a first answer again.
  */
  const [restored, setRestored] = useState<RestoredGapFill | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([recentAttempts(display.id, 1).catch(() => []), readLocalDraft(display.id)]).then(
      ([rows, draft]) => {
        if (!live || touched.current) return;
        const row = rows[0];
        const board = row === undefined ? null : restoreGapFill(row, task);
        const kept =
          draft !== null &&
          (row === undefined || draftFollows(draft.work, board) || draftIsNewer(draft, row.submittedAt))
            ? draftGapFill(draft.work, task, board)
            : null;
        if (board === null && kept === null) return;
        setValues(kept ?? board!.values);
        if (board === null) return;
        setVerdicts(board.verdicts);
        setCheckedWords(board.values);
        setRestored(board);
        if (board.attemptId !== null) adoptAttempt?.(board.attemptId);
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [display.id]);

  const change = (next: (prev: Record<GapKey, string>) => Record<GapKey, string>) => {
    touched.current = true;
    setValues(next);
  };

  const startOver = () => {
    change(() => ({}));
    setVerdicts({});
    setCheckedWords(null);
    setSelected(null);
    setRestored(null);
    adoptAttempt?.(null);
  };

  const audio = useExerciseAudio(display.content);
  const audioOn = audio.audio.enabled;
  const audioLocked = audioOn && audio.gated;

  const closed = disabled || revealed !== null;
  useLocalDraft(display.id, touched.current ? { values, checked: checkedWords } : null, {
    open: !disabled,
    closed: shellVerdict !== null || revealed !== null,
  });
  const locked = useCallback((gapKey: GapKey) => verdicts[gapKey]?.correct === true, [verdicts]);
  const canEdit = !closed && !sending && !audioLocked;

  /** A verdict counts only while the gap still holds the word it was given for. */
  const verdictFor = (gapKey: GapKey): GapVerdict | null => {
    const v = verdicts[gapKey];
    if (v === undefined || checkedWords === null) return null;
    return (checkedWords[gapKey] ?? '').trim() === (values[gapKey] ?? '').trim() ? v : null;
  };

  const free = useMemo(
    () => (task.bank === null ? [] : freeBankSlots(task.bank, values, task.allowReuse)),
    [task, values],
  );
  const remaining = free.filter(Boolean).length;
  const canCheck = gapFillCanCheck(task.gapKeys, values, checkedWords);
  const rightCount = task.gapKeys.filter((gapKey) => verdicts[gapKey]?.correct === true).length;

  // Keep the selection on a gap that can take a word.
  useEffect(() => {
    if (selected !== null && locked(selected)) setSelected(null);
  }, [selected, locked]);

  const place = (word: string) => {
    if (!canEdit) return;
    const target =
      selected ??
      task.gapKeys.find((gapKey) => !locked(gapKey) && (values[gapKey] ?? '') === '') ??
      null;
    if (target === null) return;
    change((prev) => ({ ...prev, [target]: word }));
    // Move on to the next empty gap, the way a learner reads.
    const next = task.gapKeys.find(
      (gapKey) => gapKey !== target && !locked(gapKey) && (values[gapKey] ?? '') === '',
    );
    setSelected(next ?? null);
  };

  const pressGap = (gapKey: GapKey) => {
    if (!canEdit || locked(gapKey)) return;
    if ((values[gapKey] ?? '') !== '' && task.bank !== null) {
      // A filled gap gives its word back to the bank and becomes the target.
      change((prev) => ({ ...prev, [gapKey]: '' }));
      setSelected(gapKey);
      return;
    }
    setSelected((prev) => (prev === gapKey ? null : gapKey));
  };

  const check = async () => {
    if (!canCheck || sending || closed || audioLocked) return;
    setSending(true);
    setError(null);
    try {
      const response = await checkTable(buildGapFillAnswer(task.gapKeys, values));
      setVerdicts(readGapVerdicts(response.details));
      setCheckedWords({ ...values });
      setLastResponse(response);
      setSelected(null);
      if (response.correct) finishTable(response);
    } catch {
      setError(t('exerciseRunner.gapFill.checkFailed'));
    } finally {
      setSending(false);
    }
  };

  const reveal = async () => {
    const last = lastResponse ?? (restored === null ? null : verdictOf(restored));
    if (sending || closed || last === null) return;
    setSending(true);
    setError(null);
    try {
      const attemptId = await openAttempt();
      const answers = readRevealedGaps(await revealAnswers(display.id, attemptId));
      setRevealed(answers);
      setSelected(null);
      finishTable(last);
    } catch {
      setError(t('exerciseRunner.gapFill.revealFailed'));
    } finally {
      setSending(false);
    }
  };

  /** What the author wrote about the gaps of one sentence that are wrong, or were shown. */
  const notesOf = (sentence: GapFillSentence): string[] => {
    const notes = sentence.tokens.flatMap((token) => {
      if (token.kind !== 'gap') return [];
      const v = verdictFor(token.gapKey);
      if (v?.correct === true) return [];
      const note = revealed !== null ? revealed[token.gapKey]?.why : v?.explanation;
      return note ? [note] : [];
    });
    // The gaps of one phrase usually carry the same note.
    return [...new Set(notes)];
  };

  /*
    The buttons live in the runner's footer, above the keyboard; the listening lesson has no such
    footer, and there they are drawn under the exercise.
  */
  const canReveal = lastResponse !== null || restored !== null;
  const checkLabel = t('exerciseRunner.gapFill.check');
  const revealLabel = t('exerciseRunner.gapFill.showAnswers');
  const act = useRef({ check, reveal });
  act.current = { check, reveal };
  useEffect(() => {
    if (!setFooterAction) return;
    if (closed) {
      setFooterAction(null);
      return;
    }
    setFooterAction({
      label: checkLabel,
      disabled: !canCheck || audioLocked,
      busy: sending,
      error,
      onPress: () => void act.current.check(),
      ...(canReveal ? { secondary: { label: revealLabel, onPress: () => void act.current.reveal() } } : {}),
    });
  }, [setFooterAction, closed, canCheck, audioLocked, sending, error, canReveal, checkLabel, revealLabel]);
  useEffect(() => () => setFooterAction?.(null), [setFooterAction]);

  const renderGap = (token: GapFillGapToken) => {
    const gapKey = token.gapKey;
    const shown = revealed?.[gapKey];
    const word = values[gapKey] ?? '';
    const v = verdictFor(gapKey);
    const wasRight = v?.correct === true;
    const wrong = v !== null && !v.correct && shown === undefined;
    const tone = wrong
      ? colors.danger
      : wasRight || shown !== undefined
        ? colors.accentBase
        : selected === gapKey
          ? colors.accentBase
          : colors.neutral500;
    const said = (what: string) =>
      wrong ? `${what}. ${t('exerciseRunner.gapFill.wrong')}` : what;

    const box =
      task.bank === null && shown === undefined && !wasRight ? (
        <TextInput
          style={[styles.typedGap, { borderColor: tone }, wrong && { color: colors.danger }]}
          value={word}
          onChangeText={(text) => change((prev) => ({ ...prev, [gapKey]: text }))}
          editable={canEdit}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder={token.label}
          placeholderTextColor={wrong ? colors.danger : colors.neutral500}
          accessibilityLabel={said(token.label)}
        />
      ) : (
        <TouchableOpacity
          style={[styles.gap, { borderColor: tone }, word === '' && shown === undefined && styles.gapEmpty]}
          onPress={() => pressGap(gapKey)}
          disabled={!canEdit || wasRight}
          accessibilityRole="button"
          accessibilityLabel={
            word === ''
              ? shown !== undefined
                ? `${token.label}: ${shown.word}`
                : said(t('exerciseRunner.gapFill.emptyGap', { label: token.label }))
              : said(`${token.label}: ${shown?.word ?? word}`)
          }
        >
          <Text
            style={[
              styles.gapText,
              { color: wrong || wasRight || shown !== undefined ? tone : word === '' ? colors.neutral500 : colors.text },
            ]}
          >
            {shown !== undefined && !wasRight ? shown.word : word === '' ? token.label : word}
          </Text>
        </TouchableOpacity>
      );

    return (
      <View key={gapKey} style={styles.gapWrap}>
        {token.before !== '' ? <Text style={styles.word}>{token.before}</Text> : null}
        {box}
        {token.after !== '' ? <Text style={styles.word}>{token.after}</Text> : null}
      </View>
    );
  };

  return (
    <View>
      {restored !== null && !closed && lastResponse === null ? (
        <View style={styles.restored}>
          <Text style={styles.restoredText}>
            {t('exerciseRunner.gapFill.restored', {
              correct: String(restored.correct),
              total: String(restored.total),
            })}
          </Text>
          <TouchableOpacity onPress={startOver} accessibilityRole="button">
            <Text style={styles.restoredLink}>{t('exerciseRunner.gapFill.startOver')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {audioOn ? (
        <View style={styles.audio}>
          <ExerciseAudioPlayer eng={audio} interactive={!closed} />
          {audioLocked ? (
            <AudioLockNote itemNoun={t('exerciseRunner.audio.itemNoun.gaps')} />
          ) : null}
        </View>
      ) : null}

      {task.sentences.map((sentence) => (
        <View key={sentence.id} style={styles.sentence}>
          <View style={styles.line}>
            {sentence.tokens.map((token, index) =>
              token.kind === 'gap' ? (
                renderGap(token)
              ) : (
                <Text key={`${sentence.id}-${index}`} style={styles.word}>
                  {token.text}
                </Text>
              ),
            )}
          </View>
          {sentence.hint !== undefined && !closed ? (
            <Text style={styles.hint}>
              {t('exerciseRunner.gapFill.hint', { hint: sentence.hint })}
            </Text>
          ) : null}
          <HintToggle
            // A new note is a new hint: it starts closed.
            key={notesOf(sentence).join('|')}
            lines={notesOf(sentence)}
            show={revealed === null ? t('exerciseRunner.gapFill.showHint') : t('exerciseRunner.gapFill.showWhy')}
            hide={t('exerciseRunner.gapFill.hideHint')}
          />
        </View>
      ))}

      {task.bank !== null && !closed ? (
        <View style={styles.bankBlock}>
          {task.showBankCount ? (
            <Text style={styles.remaining}>
              {t('exerciseRunner.gapFill.remaining', { count: String(remaining) })}
            </Text>
          ) : null}
          <View style={styles.bank}>
            {task.bank.map((word, index) => {
              const available = free[index];
              return (
                <TouchableOpacity
                  key={`${word}-${index}`}
                  style={[styles.chip, !available && styles.chipSpent]}
                  onPress={() => available && place(word)}
                  disabled={!available || !canEdit}
                  accessibilityRole="button"
                  accessibilityLabel={word}
                >
                  <Text style={[styles.chipText, !available && styles.chipTextSpent]}>{word}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      {lastResponse !== null && !lastResponse.correct && revealed === null ? (
        <Text style={styles.summary} accessibilityLiveRegion="polite">
          {t('exerciseRunner.gapFill.summary', {
            correct: String(rightCount),
            total: String(task.gapKeys.length),
          })}
        </Text>
      ) : null}

      {!closed && !setFooterAction ? (
        <View style={styles.actions}>
          {error !== null ? <Text style={styles.error}>{error}</Text> : null}
          <TouchableOpacity
            style={[styles.primaryBtn, (!canCheck || sending || audioLocked) && styles.btnDim]}
            onPress={() => void check()}
            disabled={!canCheck || sending || audioLocked}
            accessibilityRole="button"
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.accent300} />
            ) : (
              <Text style={styles.primaryBtnText}>{checkLabel}</Text>
            )}
          </TouchableOpacity>
          {canReveal ? (
            <TouchableOpacity
              style={[styles.ghostBtn, sending && styles.btnDim]}
              onPress={() => void reveal()}
              disabled={sending}
              accessibilityRole="button"
            >
              <Text style={styles.ghostBtnText}>{revealLabel}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {audioOn ? (
        <AudioTranscript
          audio={audio.audio}
          revealed={shellVerdict?.audioTranscript !== undefined}
          delivered={shellVerdict?.audioTranscript ?? null}
        />
      ) : null}
    </View>
  );
}

/** The words kept on the phone were typed after that very check: the draft goes on from it. */
function draftFollows(work: unknown, board: RestoredGapFill | null): boolean {
  if (board === null || typeof work !== 'object' || work === null) return false;
  const checked = (work as { checked?: unknown }).checked;
  if (typeof checked !== 'object' || checked === null) return false;
  const before = checked as Record<GapKey, string>;
  const keys = new Set([...Object.keys(before), ...Object.keys(board.values)]);
  return [...keys].every((key) => (before[key] ?? '').trim() === (board.values[key] ?? '').trim());
}

/** The verdict of a check made on an earlier visit, for closing the item without a new one. */
function verdictOf(board: RestoredGapFill): SubmitAttemptResponse {
  return {
    attemptId: board.attemptId ?? '',
    correct: false,
    score: board.score,
    passed: board.passed,
    requiresReview: false,
    feedback: { summary: '' },
  };
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    audio: {
      marginBottom: 14,
    },
    restored: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      padding: 12,
      borderRadius: 12,
      backgroundColor: colors.surface,
      marginBottom: 14,
    },
    restoredText: {
      fontSize: 13,
      color: colors.neutral400,
      flexShrink: 1,
    },
    restoredLink: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.accentBase,
    },
    sentence: {
      marginBottom: 14,
    },
    line: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: 6,
      rowGap: 8,
    },
    word: {
      fontSize: 18,
      lineHeight: 26,
      color: colors.text,
    },
    gapWrap: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    gap: {
      minWidth: 72,
      minHeight: 36,
      paddingHorizontal: 10,
      borderBottomWidth: 2,
      borderRadius: 6,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    gapEmpty: {
      borderStyle: 'dashed',
      borderWidth: 1.5,
    },
    gapText: {
      fontSize: 17,
      fontWeight: '500',
    },
    // Every typed gap is the same width: sizing one to its answer would give its length away.
    typedGap: {
      width: 132,
      minHeight: 36,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderBottomWidth: 2,
      borderRadius: 6,
      backgroundColor: colors.surface,
      fontSize: 17,
      color: colors.text,
    },
    hint: {
      fontSize: 13,
      color: colors.neutral400,
      marginTop: 6,
    },
    bankBlock: {
      marginTop: 6,
      marginBottom: 6,
    },
    remaining: {
      fontSize: 12,
      color: colors.neutral500,
      marginBottom: 8,
    },
    bank: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      minHeight: 40,
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: colors.accent900,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipSpent: {
      backgroundColor: colors.neutral800,
    },
    chipText: {
      fontSize: 16,
      fontWeight: '500',
      color: colors.text,
    },
    chipTextSpent: {
      color: colors.neutral500,
      textDecorationLine: 'line-through',
    },
    summary: {
      marginTop: 10,
      fontSize: 14,
      fontWeight: '500',
      color: colors.neutral400,
    },
    error: {
      fontSize: 13,
      color: colors.neutral400,
    },
    actions: {
      marginTop: 16,
      gap: 10,
    },
    primaryBtn: {
      borderWidth: 1,
      borderColor: colors.accentBase,
      borderRadius: 14,
      minHeight: TAP_MIN,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      fontSize: 15,
      fontWeight: '500',
      color: colors.accent300,
    },
    ghostBtn: {
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.neutral800,
      minHeight: TAP_MIN,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ghostBtnText: {
      fontSize: 15,
      fontWeight: '500',
      color: colors.neutral400,
    },
    btnDim: {
      opacity: 0.5,
    },
  });
