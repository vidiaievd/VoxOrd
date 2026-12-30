import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';
import { useExerciseAudio } from '../../hooks/useExerciseAudio';
import type { ExerciseBodyProps } from './ExerciseBody';
import { AudioLockNote, AudioTranscript, ExerciseAudioPlayer } from './audio';
import { isLocalAttempt, selfCheck } from '../../api/exercises';
import { readLearnerKey, type ErrorCorrectionKey } from '../../api/learnerKey';
import { HintToggle } from './HintToggle';
import { readLocalDraft, useLocalDraft } from './localDraft';
import { SelfCheckButton } from './SelfCheckButton';
import { PrecheckPanel } from './PrecheckPanel';
import { usePrecheckRun } from './usePrecheckRun';
import { mayAskAgain } from './templates/precheck';
import {
  readCorrectionSelfCheck,
  selfCheckBudget,
  type CorrectionSelfCheck,
  type CorrectionSelfCheckItem,
} from './templates/selfCheck';
import {
  EMPTY_EDITS,
  buildEcAnswer,
  changeCount,
  correctedWords,
  ecCanSubmit,
  ecDraft,
  editedSentence,
  insertAt,
  isAccepted,
  readEcDraft,
  readEcTask,
  restoreWord,
  rewriteWord,
  wordState,
  type EcItem,
  type SpanType,
  type StudentEdits,
} from './templates/errorCorrection';

const NORWEGIAN_CHARS = ['æ', 'ø', 'å'] as const;

/** What is open in the editor: a word to rewrite, or a slot to insert into. */
type Editing = { itemId: string; kind: 'word' | 'slot'; index: number } | null;

/**
 * `error_correction` — find the mistakes in a sentence and correct them word by word, as the
 * web runner plays it (plan 41).
 *
 * Tap a word to rewrite it or strike it out; insert a word before it, or at the end. The
 * colours say only what the learner did, never whether it was right — which words are wrong
 * is withheld until a teacher has read the work, and the engine only ever approves. The
 * footer's Check hands every sentence's edits in at once.
 *
 * On one's own nobody will read the work, so it is played like the gap-fill (platform plan 903):
 * «Check» in the footer as often as anything has changed, sentences with a mistake left turn red,
 * an all-right check hands the work in by itself, and «Show answers» writes the right sentence
 * over the faulty one. At a school the check stays on the author's budget and the footer hands in.
 * Corrections not handed in are kept on the phone either way.
 *
 * The attempt is opened on mount: the counts the author may show ("3 mistakes to find") are
 * computed from the key, so they arrive with the attempt's projection, not with the display.
 */
export function ErrorCorrectionBody({
  display,
  disabled,
  verdict,
  onAnswerChange,
  openAttempt,
  openedContent,
  precheckAvailable,
  schoolLearner,
  checkTable,
  finishTable,
  setFooterAction,
}: ExerciseBodyProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  const [projection, setProjection] = useState<unknown>(null);
  /** The attempt lives on this phone alone: the author's answer cannot be shown from it. */
  const [onPhone, setOnPhone] = useState(false);
  useEffect(() => {
    let live = true;
    openAttempt()
      .then((attemptId) => {
        if (!live) return;
        setProjection(openedContent?.() ?? null);
        setOnPhone(isLocalAttempt(attemptId));
      })
      // Without the attempt the counts are missing, nothing else: the display document
      // carries every sentence, and the footer's Check opens the attempt again.
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [display.id]);

  const task = useMemo(() => readEcTask(display.content, projection), [display.content, projection]);
  const [value, setValue] = useState<Record<string, StudentEdits>>({});
  const [editing, setEditing] = useState<Editing>(null);
  const [draft, setDraftState] = useState('');
  // Read on commit instead of `draft`: «Done» can arrive before the render that carries the
  // last letter, and the closure would then save the word one letter short.
  const draftRef = useRef('');
  const setDraft = (text: string) => {
    draftRef.current = text;
    setDraftState(text);
  };
  const caret = useRef({ start: 0, end: 0 });

  useEffect(() => {
    onAnswerChange(buildEcAnswer(task.items, value), ecCanSubmit(task.items, value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task, value]);

  // Corrections begun on an earlier visit, unless the learner has already started again.
  const touchedRef = useRef(false);
  useEffect(() => {
    let live = true;
    void readLocalDraft(display.id).then((draft) => {
      if (!live || draft === null || touchedRef.current) return;
      const kept = readEcDraft(draft.work, readEcTask(display.content, null).items);
      if (kept !== null) setValue(kept);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [display.id]);
  useLocalDraft(display.id, touchedRef.current ? ecDraft(task.items, value) : null, {
    open: !disabled,
    closed: verdict !== null,
  });

  useEffect(() => {
    if (disabled) setEditing(null);
  }, [disabled]);

  // The self-check: mistakes fixed and left, before a teacher reads it — on the author's budget.
  const budget = selfCheckBudget(display.content);
  const [checked, setChecked] = useState<CorrectionSelfCheck | null>(null);
  /** The edits that check was given: its word on a sentence holds until the sentence changes. */
  const [checkedValue, setCheckedValue] = useState<Record<string, StudentEdits>>({});
  const [checksLeft, setChecksLeft] = useState(budget);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  // Where the school lets its learners rehearse, the one button asks the engine's `check` — the
  // same free reading against the key, and a model where the key is not enough (plan 84).
  // Unknown counts as a school (`useSchoolLearner`): only a known own plan pays itself.
  const ownPlan = schoolLearner === false;
  const precheck = usePrecheckRun(display.id, openAttempt, ownPlan);
  const viaCheck = precheckAvailable === true && !precheck.closed;
  // The whole exercise in the footer's one button — see the note on the component.
  const alone = ownPlan && budget > 0 && setFooterAction !== undefined;
  const runSelfCheck = async (withModel = viaCheck) => {
    const given = value;
    if (withModel) {
      const answer = await precheck.run(buildEcAnswer(task.items, value));
      if (answer !== null && answer.selfCheck !== null) {
        const read = readCorrectionSelfCheck(answer.selfCheck);
        setChecked(read);
        setCheckedValue(given);
        setChecksLeft(read.checksLeft);
      }
      return;
    }
    setChecking(true);
    setCheckError(null);
    try {
      const attemptId = await openAttempt();
      const read = readCorrectionSelfCheck(
        await selfCheck(display.id, attemptId, buildEcAnswer(task.items, value)),
      );
      setChecked(read);
      setCheckedValue(given);
      setChecksLeft(read.checksLeft);
      if (alone && allFixed(read)) finishTable(await checkTable(buildEcAnswer(task.items, given)));
    } catch {
      setCheckError(t('exerciseRunner.errorCorrection.selfCheck.failed'));
    } finally {
      setChecking(false);
    }
  };

  const audio = useExerciseAudio(display.content);
  const audioOn = audio.audio.enabled;
  const locked = disabled || (audioOn && audio.gated);

  /** What the last check said of a sentence — null once the sentence has changed since. */
  const saidOf = (itemId: string): CorrectionSelfCheckItem | null => {
    const said = checked?.items[itemId];
    if (said === undefined) return null;
    return sameEdits(checkedValue[itemId], value[itemId]) ? said : null;
  };
  const changedSinceCheck =
    checked === null || task.items.some((item) => !sameEdits(checkedValue[item.id], value[item.id]));

  const [closing, setClosing] = useState(false);
  /** Close the item with the work as it stands: the author's answer opens with the hand-in. */
  const close = async () => {
    setClosing(true);
    setCheckError(null);
    try {
      finishTable(await checkTable(buildEcAnswer(task.items, value)));
    } catch {
      setCheckError(t('exerciseRunner.gapFill.revealFailed'));
    } finally {
      setClosing(false);
    }
  };

  const touched = task.items.filter((item) => changeCount(value[item.id]) > 0).length;
  const passage = task.mode === 'passage';

  const showsKey = !onPhone && showsAnswers(display.content);
  const checkLabel = t('exerciseRunner.check');
  const closeLabel = showsKey ? t('exerciseRunner.gapFill.showAnswers') : t('exerciseRunner.done');
  const canCheck = touched > 0 && changedSinceCheck && checksLeft > 0 && editing === null && !locked;
  const act = useRef({ runSelfCheck, close });
  act.current = { runSelfCheck, close };
  useEffect(() => {
    if (!alone || !setFooterAction) return;
    if (disabled) {
      setFooterAction(null);
      return;
    }
    setFooterAction({
      label: checkLabel,
      disabled: !canCheck,
      busy: checking || closing,
      error: checkError,
      onPress: () => void act.current.runSelfCheck(false),
      ...(checked !== null ? { secondary: { label: closeLabel, onPress: () => void act.current.close() } } : {}),
    });
  }, [alone, setFooterAction, disabled, canCheck, checking, closing, checkError, checked, checkLabel, closeLabel]);
  useEffect(() => () => setFooterAction?.(null), [setFooterAction]);

  // The author's answer, once the hand-in opened it: written into the sentences themselves.
  const answer = useMemo(() => correctionKey(verdict?.key), [verdict]);

  const open = (next: NonNullable<Editing>, text: string) => {
    if (locked) return;
    setEditing(next);
    setDraft(text);
    caret.current = { start: text.length, end: text.length };
  };

  const update = (itemId: string, change: (edits: StudentEdits) => StudentEdits) => {
    touchedRef.current = true;
    setValue((prev) => ({ ...prev, [itemId]: change(prev[itemId] ?? EMPTY_EDITS) }));
  };

  const commit = (item: EcItem, text: string) => {
    if (editing === null) return;
    if (editing.kind === 'word') {
      const word = item.words[editing.index];
      update(item.id, (edits) => rewriteWord(edits, editing.index, word, text));
    } else {
      update(item.id, (edits) => insertAt(edits, editing.index, text));
    }
    setEditing(null);
  };

  const insertChar = (char: string) => {
    const { start, end } = caret.current;
    const current = draftRef.current;
    const at = Math.min(start, current.length);
    setDraft(current.slice(0, at) + char + current.slice(Math.min(end, current.length)));
    caret.current = { start: at + char.length, end: at + char.length };
  };

  const renderEditor = (item: EcItem) => {
    if (editing === null || editing.itemId !== item.id) return null;
    const edits = value[item.id] ?? EMPTY_EDITS;
    const isWord = editing.kind === 'word';
    const word = isWord ? item.words[editing.index] : '';
    const edited = isWord && wordState(edits, editing.index) !== 'plain';
    const existingInsert = !isWord && (edits.ins[editing.index] ?? '') !== '';

    return (
      <View style={styles.editor}>
        <Text style={styles.editorLabel}>
          {isWord
            ? t('exerciseRunner.errorCorrection.wordLabel', { text: word })
            : editing.index >= item.words.length
              ? t('exerciseRunner.errorCorrection.insertEnd')
              : t('exerciseRunner.errorCorrection.insertBeforeLabel', {
                  text: item.words[editing.index],
                })}
        </Text>
        {/* Actions above the field: Android lifts the focused field over the keyboard,
            so whatever sits below it would be hidden while typing. */}
        <View style={styles.editorRow}>
          {task.keyboard
            ? NORWEGIAN_CHARS.map((char) => (
                <Pressable
                  key={char}
                  style={({ pressed }) => [styles.charKey, pressed && styles.charKeyPressed]}
                  onPress={() => insertChar(char)}
                  accessibilityLabel={char}
                >
                  <Text style={styles.charKeyText}>{char}</Text>
                </Pressable>
              ))
            : null}
        </View>
        <View style={styles.editorRow}>
          <TouchableOpacity style={styles.primarySmall} onPress={() => commit(item, draftRef.current)}>
            <Text style={styles.primarySmallText}>{t('exerciseRunner.errorCorrection.done')}</Text>
          </TouchableOpacity>
          {isWord ? (
            <TouchableOpacity style={styles.ghostSmall} onPress={() => commit(item, '')}>
              <Text style={styles.ghostSmallText}>{t('exerciseRunner.errorCorrection.strike')}</Text>
            </TouchableOpacity>
          ) : null}
          {edited ? (
            <TouchableOpacity
              style={styles.ghostSmall}
              onPress={() => {
                update(item.id, (e) => restoreWord(e, editing.index));
                setEditing(null);
              }}
            >
              <Text style={styles.ghostSmallText}>{t('exerciseRunner.errorCorrection.restore')}</Text>
            </TouchableOpacity>
          ) : null}
          {isWord ? (
            <TouchableOpacity
              style={styles.ghostSmall}
              onPress={() =>
                open(
                  { itemId: item.id, kind: 'slot', index: editing.index },
                  edits.ins[editing.index] ?? '',
                )
              }
            >
              <Text style={styles.ghostSmallText}>{t('exerciseRunner.errorCorrection.insertBefore')}</Text>
            </TouchableOpacity>
          ) : null}
          {existingInsert ? (
            <TouchableOpacity style={styles.ghostSmall} onPress={() => commit(item, '')}>
              <Text style={styles.ghostSmallText}>{t('exerciseRunner.errorCorrection.removeInsert')}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.ghostSmall} onPress={() => setEditing(null)}>
            <Text style={styles.ghostSmallText}>{t('exerciseRunner.errorCorrection.cancel')}</Text>
          </TouchableOpacity>
        </View>
        <TextInput
          style={styles.editorInput}
          value={draft}
          onChangeText={setDraft}
          onSelectionChange={(event) => {
            caret.current = event.nativeEvent.selection;
          }}
          onSubmitEditing={() => commit(item, draftRef.current)}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          placeholder={isWord ? t('exerciseRunner.errorCorrection.strikePlaceholder') : ''}
          placeholderTextColor={colors.neutral500}
        />
      </View>
    );
  };

  const renderSentence = (item: EcItem) => {
    const edits = value[item.id] ?? EMPTY_EDITS;
    const insertChip = (slot: number) => {
      const inserted = edits.ins[slot];
      if (inserted === undefined || inserted.trim() === '') return null;
      return (
        <TouchableOpacity
          key={`ins-${slot}`}
          style={styles.insertChip}
          disabled={locked}
          onPress={() => open({ itemId: item.id, kind: 'slot', index: slot }, inserted)}
          accessibilityLabel={t('exerciseRunner.errorCorrection.insertedLabel', { text: inserted })}
        >
          <Text style={styles.insertChipText}>+ {inserted}</Text>
        </TouchableOpacity>
      );
    };

    return (
      <View style={styles.line}>
        {item.words.map((word, index) => {
          const state = wordState(edits, index);
          const active =
            editing?.itemId === item.id && editing.kind === 'word' && editing.index === index;
          return (
            <React.Fragment key={index}>
              {insertChip(index)}
              <TouchableOpacity
                style={[styles.word, active && styles.wordActive]}
                disabled={locked}
                onPress={() =>
                  open(
                    { itemId: item.id, kind: 'word', index },
                    state === 'edited' ? edits.fix[index] ?? word : state === 'removed' ? '' : word,
                  )
                }
                accessibilityLabel={t('exerciseRunner.errorCorrection.wordLabel', { text: word })}
              >
                {state === 'plain' ? (
                  <Text style={styles.wordText}>{word}</Text>
                ) : (
                  <Text>
                    <Text style={styles.wordStruck}>{word}</Text>
                    {state === 'edited' ? (
                      <Text style={styles.wordFixed}> {edits.fix[index]}</Text>
                    ) : null}
                  </Text>
                )}
              </TouchableOpacity>
            </React.Fragment>
          );
        })}
        {insertChip(item.words.length)}
      </View>
    );
  };

  return (
    <View>
      {audioOn ? (
        <View style={styles.audio}>
          <ExerciseAudioPlayer eng={audio} interactive={!disabled} />
          {audio.gated ? <AudioLockNote itemNoun={t('exerciseRunner.audio.itemNoun.sentences')} /> : null}
        </View>
      ) : null}

      {task.totalErrors !== undefined ? (
        <Text style={styles.toFind}>
          {t('exerciseRunner.errorCorrection.toFind', { count: task.totalErrors })}
        </Text>
      ) : null}
      {task.note !== '' && !disabled ? <Text style={styles.note}>{task.note}</Text> : null}
      {!disabled ? <Text style={styles.howTo}>{t('exerciseRunner.errorCorrection.howTo')}</Text> : null}
      {task.items.length > 1 ? (
        <Text style={styles.progress}>
          {t('exerciseRunner.errorCorrection.progress', { touched, total: task.items.length })}
        </Text>
      ) : null}

      {task.items.map((item, index) => {
        const changes = changeCount(value[item.id]);
        const said = disabled ? null : saidOf(item.id);
        const right = answer?.items.find((row) => row.id === item.id);
        const accepted =
          right !== undefined &&
          isAccepted(editedSentence(item, value[item.id]), [right.corrected, ...right.alternatives]);
        const edge =
          said === null
            ? accepted
              ? colors.accentBase
              : null
            : isFixed(said)
              ? colors.accentBase
              : colors.danger;
        return (
          <View
            key={item.id}
            style={[
              styles.card,
              passage && index > 0 && styles.cardJoined,
              edge !== null && { borderWidth: 1.5, borderColor: edge },
            ]}
          >
            {!passage && task.items.length > 1 ? (
              <Text style={styles.number}>{index + 1}</Text>
            ) : null}
            {right !== undefined && !accepted ? (
              <CorrectedSentence row={right} yours={changes > 0 ? editedSentence(item, value[item.id]) : null} />
            ) : (
              renderSentence(item)
            )}
            {renderEditor(item)}

            {!disabled ? (
              <View style={styles.meta}>
                <TouchableOpacity
                  disabled={locked}
                  onPress={() =>
                    open(
                      { itemId: item.id, kind: 'slot', index: item.words.length },
                      (value[item.id] ?? EMPTY_EDITS).ins[item.words.length] ?? '',
                    )
                  }
                >
                  <Text style={styles.link}>{t('exerciseRunner.errorCorrection.addAtEnd')}</Text>
                </TouchableOpacity>
                {passage && item.errorCount !== undefined ? (
                  <Text style={styles.metaText}>
                    {t('exerciseRunner.errorCorrection.inThis', { count: item.errorCount })}
                  </Text>
                ) : null}
                <Text style={styles.metaText}>
                  {changes === 0
                    ? t('exerciseRunner.errorCorrection.noChanges')
                    : t('exerciseRunner.errorCorrection.changes', { count: changes })}
                </Text>
                {changes > 0 ? (
                  <TouchableOpacity
                    onPress={() => {
                      update(item.id, () => EMPTY_EDITS);
                      setEditing(null);
                    }}
                  >
                    <Text style={styles.link}>{t('exerciseRunner.errorCorrection.reset')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
            {item.errorTypes !== undefined && !disabled ? (
              <Text style={styles.metaText}>
                {t('exerciseRunner.errorCorrection.types', {
                  types: item.errorTypes.map((type) => typeName(t, type)).join(', '),
                })}
              </Text>
            ) : null}
            {item.hint !== undefined && !disabled ? (
              <HintToggle
                lines={[item.hint]}
                show={t('exerciseRunner.errorCorrection.showHint')}
                hide={t('exerciseRunner.errorCorrection.hideHint')}
              />
            ) : null}
            {said !== null ? (
              <CorrectionNote feedback={said} />
            ) : null}
          </View>
        );
      })}

      {alone && !disabled && viaCheck && checked !== null && !allFixed(checked) && precheck.result === null ? (
        <TouchableOpacity
          style={styles.askAi}
          disabled={precheck.busy}
          onPress={() => void runSelfCheck(true)}
          accessibilityRole="button"
        >
          <Text style={[styles.link, precheck.busy && { color: colors.neutral500 }]}>
            {precheck.busy ? t('exerciseRunner.precheck.busy') : t('exerciseRunner.errorCorrection.askAi')}
          </Text>
          {precheck.error !== null ? <Text style={styles.metaText}>{precheck.error}</Text> : null}
        </TouchableOpacity>
      ) : null}
      {!alone && !disabled && (viaCheck || budget > 0) ? (
        <SelfCheckButton
          label={
            viaCheck
              ? t('exerciseRunner.precheck.button')
              : t('exerciseRunner.errorCorrection.selfCheck.button', { left: checksLeft })
          }
          spentLabel={
            viaCheck ? t('exerciseRunner.precheck.button') : t('exerciseRunner.errorCorrection.selfCheck.spent')
          }
          left={viaCheck ? (mayAskAgain(precheck.result?.remaining ?? null) ? 1 : 0) : checksLeft}
          busy={viaCheck ? precheck.busy : checking}
          disabled={touched === 0}
          summary={
            checked === null
              ? null
              : t('exerciseRunner.errorCorrection.selfCheck.summary', {
                  fixed: checked.fixedCount,
                  total: checked.spanCount,
                })
          }
          error={viaCheck ? precheck.error : checkError}
          busyNote={viaCheck ? t('exerciseRunner.precheck.busy') : undefined}
          onPress={() => void runSelfCheck()}
        />
      ) : null}
      {!disabled && viaCheck && precheck.result !== null ? <PrecheckPanel result={precheck.result} ownPlan={ownPlan} /> : null}

      {audioOn ? (
        <AudioTranscript
          audio={audio.audio}
          revealed={verdict?.audioTranscript !== undefined}
          delivered={verdict?.audioTranscript ?? null}
        />
      ) : null}
    </View>
  );
}

/** Explicit branches rather than a computed key, so every name stays a checked key. */
function typeName(t: ReturnType<typeof useTranslation>['t'], type: SpanType): string {
  switch (type) {
    case 'form':
      return t('exerciseRunner.errorCorrection.type.form');
    case 'order':
      return t('exerciseRunner.errorCorrection.type.order');
    case 'extra':
      return t('exerciseRunner.errorCorrection.type.extra');
    case 'missing':
      return t('exerciseRunner.errorCorrection.type.missing');
    case 'spelling':
      return t('exerciseRunner.errorCorrection.type.spelling');
    case 'function':
      return t('exerciseRunner.errorCorrection.type.function');
  }
}

/** One sentence of a self-check: counts and types only — never which word. */
function CorrectionNote({ feedback }: { feedback: CorrectionSelfCheckItem }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const { fixedCount, spanCount, strayEdits } = feedback;
  const left = spanCount - fixedCount;
  const headline =
    spanCount === 0
      ? t('exerciseRunner.errorCorrection.selfCheck.itemClean')
      : left === 0
        ? t('exerciseRunner.errorCorrection.selfCheck.itemAll')
        : fixedCount === 0
          ? t('exerciseRunner.errorCorrection.selfCheck.itemNone')
          : t('exerciseRunner.errorCorrection.selfCheck.itemSome', { fixed: fixedCount, total: spanCount });
  const types = (feedback.remainingTypes ?? []).filter((type): type is SpanType =>
    ['form', 'order', 'extra', 'missing', 'spelling', 'function'].includes(type),
  );
  const done = left === 0 && strayEdits === 0;
  return (
    <View style={[styles.selfCheck, { borderColor: done ? colors.accentBase : colors.danger }]}>
      <Text style={[styles.selfCheckHead, done && { color: colors.accent300 }]}>{headline}</Text>
      {left > 0 ? (
        <Text style={styles.metaText}>
          {t('exerciseRunner.errorCorrection.selfCheck.remaining', { count: left })}
          {types.length > 0 ? ` — ${types.map((type) => typeName(t, type)).join(', ')}` : ''}
        </Text>
      ) : null}
      {strayEdits > 0 ? (
        <Text style={styles.metaText}>
          {t('exerciseRunner.errorCorrection.selfCheck.stray', { count: strayEdits })}
        </Text>
      ) : null}
    </View>
  );
}

/** The right sentence over the faulty one, and the author's notes behind «Why?». */
function CorrectedSentence({ row, yours }: { row: ErrorCorrectionKey['items'][number]; yours: string | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <View>
      <View style={styles.line} accessible accessibilityLabel={row.corrected}>
        {correctedWords(row.wrong, row.corrected).map((word, index) => (
          <View key={index} style={styles.word}>
            <Text
              style={
                word.kind === 'gone' ? styles.wordStruck : word.kind === 'new' ? styles.wordFixed : styles.wordText
              }
            >
              {word.text}
            </Text>
          </View>
        ))}
      </View>
      {yours !== null ? (
        <Text style={styles.metaText}>{t('exerciseRunner.errorCorrection.yours', { text: yours })}</Text>
      ) : null}
      <HintToggle
        lines={[...new Set(row.fixes.map((fix) => fix.note.trim()).filter((note) => note !== ''))]}
        show={t('exerciseRunner.gapFill.showWhy')}
        hide={t('exerciseRunner.gapFill.hideHint')}
      />
    </View>
  );
}

const isFixed = (said: CorrectionSelfCheckItem): boolean =>
  said.fixedCount === said.spanCount && said.strayEdits === 0;

/** Every mistake corrected and nothing else touched — the engine's `keySettles`. */
const allFixed = (check: CorrectionSelfCheck): boolean =>
  check.spanCount > 0 && Object.values(check.items).every(isFixed);

const sameEdits = (a: StudentEdits | undefined, b: StudentEdits | undefined): boolean =>
  JSON.stringify(a ?? EMPTY_EDITS) === JSON.stringify(b ?? EMPTY_EDITS);

/** The author lets the answer be seen after the hand-in (`flow.showRefs`). */
function showsAnswers(content: unknown): boolean {
  const flow = (content as { flow?: { showRefs?: unknown } } | null)?.flow;
  return flow?.showRefs !== 'never';
}

function correctionKey(raw: unknown): ErrorCorrectionKey | null {
  const key = readLearnerKey(raw);
  return key !== null && key.templateCode === 'error_correction' ? (key as ErrorCorrectionKey) : null;
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    audio: { marginBottom: 14 },
    askAi: { minHeight: 44, justifyContent: 'center' },
    toFind: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.accentBase,
      marginBottom: 6,
    },
    note: { fontSize: 13, color: colors.neutral400, marginBottom: 8, lineHeight: 18 },
    howTo: { fontSize: 13, color: colors.neutral500, marginBottom: 10, lineHeight: 18 },
    progress: { fontSize: 12, color: colors.neutral500, marginBottom: 10 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 14,
      marginBottom: 12,
    },
    cardJoined: { marginTop: -8 },
    number: { fontSize: 12, fontWeight: '500', color: colors.neutral500, marginBottom: 6 },
    line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 6 },
    word: {
      paddingHorizontal: 4,
      paddingVertical: 4,
      marginRight: 2,
      borderRadius: 6,
      minHeight: 32,
      justifyContent: 'center',
    },
    wordActive: { backgroundColor: colors.accent900 },
    wordText: { fontSize: 18, lineHeight: 24, color: colors.text },
    wordStruck: {
      fontSize: 18,
      lineHeight: 24,
      color: colors.neutral500,
      textDecorationLine: 'line-through',
    },
    wordFixed: { fontSize: 18, lineHeight: 24, fontWeight: '500', color: colors.accentBase },
    insertChip: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      marginRight: 4,
      borderRadius: 8,
      backgroundColor: colors.accent900,
    },
    insertChipText: { fontSize: 17, fontWeight: '500', color: colors.accentBase },
    editor: {
      marginTop: 10,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.accentBase,
      backgroundColor: colors.surface,
      gap: 8,
    },
    editorLabel: { fontSize: 12, fontWeight: '500', color: colors.neutral500 },
    editorInput: {
      fontSize: 18,
      color: colors.text,
      borderBottomWidth: 2,
      borderColor: colors.accentBase,
      paddingVertical: 6,
    },
    editorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    charKey: {
      minWidth: 40,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.neutral800,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    charKeyPressed: { backgroundColor: colors.accent900 },
    charKeyText: { fontSize: 18, fontWeight: '500', color: colors.text },
    primarySmall: {
      borderWidth: 1,
      borderColor: colors.accentBase,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 9,
    },
    primarySmallText: { fontSize: 14, fontWeight: '500', color: colors.accent300 },
    ghostSmall: {
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: colors.neutral800,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    ghostSmallText: { fontSize: 14, fontWeight: '500', color: colors.neutral400 },
    meta: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: 14,
      rowGap: 4,
      marginTop: 10,
    },
    metaText: { fontSize: 12, color: colors.neutral500 },
    link: { fontSize: 13, fontWeight: '500', color: colors.accentBase, paddingVertical: 4 },
    selfCheck: { marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 1.5, gap: 4 },
    selfCheckHead: { fontSize: 13, fontWeight: '500', color: colors.neutral400 },
  });
