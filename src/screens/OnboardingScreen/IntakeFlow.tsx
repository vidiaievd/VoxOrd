import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { getTimeZone } from 'react-native-localize';
import { useTheme } from '../../providers/ThemeProvider';
import { Button, Icon, ProgressTrack, useToast } from '../../components/ui';
import { useTranslation } from '../../i18n';
import { fillTimezone, saveMyIntake, type StudentIntake } from '../../api/intake';
import { accountPrefsStore } from '../../store/accountPrefsStore';
import { onboardingStore } from '../../store/onboardingStore';
import {
  intakeProblem,
  toIntakeInput,
  type DraftLanguage,
  type IntakeProblem,
  type StudentIntakeDraft,
} from '../../lib/intake/rules';
import { intakeSteps, stepProblem } from '../../lib/intake/steps';
import { RevealProblemContext } from './parts';
import { languageName } from '../../lib/intake/languageNames';
import {
  hasReminderScheduler,
  loadReminder,
  openExactReminderSettings,
  reminderIsExact,
  requestNotificationPermission,
  saveReminder,
  DEFAULT_REMINDER,
  type ReminderSetting,
} from '../../lib/reminder';
import {
  AboutScreen,
  GoalScreen,
  InterestsScreen,
  LanguagesScreen,
  LevelScreen,
  RhythmScreen,
} from './IntakeScreens';

interface Props {
  mode: 'onboarding' | 'edit';
  userId: string;
  initialDraft: StudentIntakeDraft;
  /** Where the learner stopped last time (onboarding only). */
  initialStep?: number;
  /** Languages with a published public course; `null` — the catalogue could not be read. */
  catalog: string[] | null;
  /** The questionnaire is saved — onboarding: after «Done»; editing: at once. */
  onSaved: (intake: StudentIntake) => void;
  /** Editing only: leave without saving (the header's back arrow does the same). */
  onCancel?: () => void;
}

/** How far above a revealed problem line the scroll stops — its field's label stays in view. */
const REVEAL_MARGIN = 160;

/**
 * The questionnaire's screens (plan 97, §4) for the first onboarding and for editing it from
 * the profile: one save at the end; the onboarding's answers survive closing the app (draft per
 * account). The rhythm screen also asks for the daily reminder — the time stays on the phone,
 * turning it on asks for the notification permission (Р10).
 */
export function IntakeFlow({ mode, userId, initialDraft, initialStep = 0, catalog, onSaved, onCancel }: Props) {
  const { t, language: ui } = useTranslation();
  const { colors, typography } = useTheme();
  const toast = useToast();
  const [draft, setDraft] = useState<StudentIntakeDraft>(initialDraft);
  const [stepIndex, setStepIndex] = useState(initialStep);
  const [problem, setProblem] = useState<IntakeProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<StudentIntake | null>(null);
  const [reminder, setReminder] = useState<ReminderSetting>(DEFAULT_REMINDER);
  const [reminderNote, setReminderNote] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);

  /** A problem line out of sight: scroll so it sits near the top, under its field's label. */
  const revealProblem = useCallback((line: React.ComponentRef<typeof Text>) => {
    const content = contentRef.current;
    if (!content) return;
    line.measureLayout(content, (_x, y) => {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - REVEAL_MARGIN), animated: true });
    });
  }, []);

  const steps = useMemo(() => intakeSteps(draft.languages.length, mode), [draft.languages.length, mode]);
  const step = steps[Math.min(stepIndex, steps.length - 1)]!;
  const questionCount = mode === 'onboarding' ? steps.length - 1 : steps.length;

  /** Whether the reminder would ring minute-true; false — Android may be up to an hour late (OQ-136). */
  const [exact, setExact] = useState<boolean | null>(null);

  useEffect(() => {
    loadReminder().then(setReminder);
  }, []);

  // Read again on coming back from the system screen of exact alarms.
  useEffect(() => {
    const read = () => reminderIsExact().then(setExact);
    read();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [stepIndex]);

  // The draft survives closing the app until the one save at the end (onboarding only).
  useEffect(() => {
    if (mode === 'onboarding' && step.kind !== 'done') onboardingStore.saveDraft(userId, { draft, stepIndex });
  }, [mode, userId, draft, stepIndex, step.kind]);

  function patch(change: Partial<StudentIntakeDraft>) {
    setDraft((d) => ({ ...d, ...change }));
    setProblem(null);
  }

  function patchLanguage(index: number, change: Partial<DraftLanguage>) {
    setDraft((d) => ({ ...d, languages: d.languages.map((l, i) => (i === index ? { ...l, ...change } : l)) }));
    setProblem(null);
  }

  async function changeReminder(next: ReminderSetting) {
    setReminder(next);
    if (!next.enabled) {
      setReminderNote(null);
      return;
    }
    if (!reminder.enabled) {
      const allowed = await requestNotificationPermission();
      if (!allowed) {
        setReminderNote(t('intake.rhythm.permissionDenied'));
        return;
      }
    }
    setReminderNote(hasReminderScheduler() ? null : t('intake.rhythm.notScheduled'));
  }

  function back() {
    setProblem(null);
    if (stepIndex === 0) onCancel?.();
    else setStepIndex((i) => i - 1);
  }

  function next() {
    const found = stepProblem(step, draft);
    if (found) {
      setProblem(found);
      return;
    }
    if (step.kind === 'rhythm') {
      save();
      return;
    }
    setStepIndex((i) => i + 1);
  }

  /** «Later» on an optional screen: leave it as it is and go on (plan 97, rule 5). */
  function later() {
    setProblem(null);
    setStepIndex((i) => i + 1);
  }

  async function save() {
    const input = toIntakeInput(draft);
    const found = intakeProblem(input);
    if (found) {
      // A rule broken on a screen already passed (a draft from an older build) — go back to it.
      const at = steps.findIndex((s) => stepProblem(s, draft) !== null);
      if (at >= 0) setStepIndex(at);
      setProblem(found);
      return;
    }
    setSaving(true);
    try {
      const result = await saveMyIntake(input);
      await fillTimezone(getTimeZone());
      // The minutes a day are the settings' «daily goal» too.
      accountPrefsStore.refresh().catch(() => undefined);
      await saveReminder(reminder, {
        title: t('intake.rhythm.notificationTitle'),
        body: t('intake.rhythm.notificationBody', { minutes: input.dailyGoalMin }),
        channelName: t('intake.rhythm.channelName'),
      });
      if (mode === 'onboarding') {
        await onboardingStore.markDone(userId);
        setSaved(result);
        setStepIndex(steps.length - 1);
      } else {
        toast.show(t('intake.saved'));
        onSaved(result);
      }
    } catch {
      toast.show(t('intake.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  if (step.kind === 'done') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
        <Icon name="Sparkle" size={40} color={colors.accent300} />
        <Text style={[typography.h1, { color: colors.text, textAlign: 'center' }]} accessibilityRole="header">
          {t('intake.done.title', { name: draft.displayName.trim() })}
        </Text>
        <Text style={[typography.body, { color: colors.neutral400, textAlign: 'center' }]}>{t('intake.done.body')}</Text>
        {/* Until the home screen after onboarding is decided (plan 97, Q5): Today. */}
        <Button
          label={t('intake.done.cta')}
          onPress={() => saved && onSaved(saved)}
          style={{ marginTop: 10, alignSelf: 'stretch' }}
        />
      </View>
    );
  }

  const language = step.kind === 'level' || step.kind === 'goal' ? draft.languages[step.index] : undefined;
  const title =
    step.kind === 'level' || step.kind === 'goal'
      ? t(`intake.${step.kind}.title`, { language: languageName(language?.code ?? '', ui) })
      : t(`intake.${step.kind}.title`);
  const optional = step.kind === 'interests';
  const nothingChosen = draft.interestOrder.length === 0 && !draft.interestNote.trim();
  const isLast = step.kind === 'rhythm';

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 18, paddingTop: 12, gap: 8 }}>
        <Text style={[typography.overline, { color: colors.neutral400 }]}>
          {t('intake.progress', { current: stepIndex + 1, total: questionCount })}
        </Text>
        <ProgressTrack value={(stepIndex + 1) / questionCount} />
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 18, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <RevealProblemContext.Provider value={revealProblem}>
          <View ref={contentRef} collapsable={false}>
            <Text style={[typography.h1, { color: colors.text }]} accessibilityRole="header">
              {title}
            </Text>
            <Text style={[typography.body, { color: colors.neutral400, marginTop: 6, marginBottom: 20 }]}>
              {t(`intake.${step.kind}.subtitle`)}
            </Text>

            {step.kind === 'about' && <AboutScreen draft={draft} patch={patch} problem={problem} />}
            {step.kind === 'languages' && <LanguagesScreen draft={draft} patch={patch} problem={problem} catalog={catalog} />}
            {step.kind === 'level' && language && (
              <LevelScreen language={language} onChange={(level) => patchLanguage(step.index, { level })} problem={problem} />
            )}
            {step.kind === 'goal' && language && (
              <GoalScreen language={language} onChange={(change) => patchLanguage(step.index, change)} problem={problem} />
            )}
            {step.kind === 'interests' && <InterestsScreen draft={draft} patch={patch} problem={problem} />}
            {step.kind === 'rhythm' && (
              <RhythmScreen
                draft={draft}
                patch={patch}
                problem={problem}
                reminder={reminder}
                onReminderChange={changeReminder}
                reminderNote={reminderNote}
                inexact={exact === false}
                onAllowExact={() => openExactReminderSettings()}
              />
            )}
          </View>
        </RevealProblemContext.Provider>
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          paddingHorizontal: 18,
          paddingVertical: 12,
          borderTopWidth: 1,
          borderTopColor: colors.neutral800,
        }}
      >
        {stepIndex > 0 || onCancel ? (
          <Pressable onPress={back} disabled={saving} accessibilityRole="button" hitSlop={8} testID="intake-back">
            <Text style={[typography.cardTitleMedium, { color: colors.accent300 }]}>{t('intake.back')}</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {optional && nothingChosen ? (
          <Button label={t('intake.later')} variant="secondary" onPress={later} />
        ) : saving ? (
          <ActivityIndicator color={colors.accent300} />
        ) : (
          <Button
            label={isLast ? (mode === 'onboarding' ? t('intake.finish') : t('intake.save')) : t('intake.next')}
            onPress={next}
          />
        )}
      </View>
    </View>
  );
}
