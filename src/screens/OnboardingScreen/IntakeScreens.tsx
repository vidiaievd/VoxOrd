import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { Toggle } from '../../components/ui';
import { isUiLanguage, UI_LANGUAGES, UI_LANGUAGE_ENDONYMS, useTranslation } from '../../i18n';
import { settingsStore } from '../../store/settingsStore';
import {
  DAILY_GOAL_OPTIONS,
  examsFor,
  INTAKE_LEVELS,
  INTAKE_LIMITS,
  LEARNER_GOALS,
  LEARNER_INTERESTS,
  OWN_INTEREST,
  WORK_FIELDS,
  type IntakeLevel,
} from '../../contracts/enums/learner-intake';
import {
  DISPLAY_NAME_MAX,
  newDraftLanguage,
  suggestedNativeLanguage,
  toggleGoal,
  toggleInterest,
  withInterestNote,
  type DraftLanguage,
  type IntakeProblem,
  type StudentIntakeDraft,
} from '../../lib/intake/rules';
import { monthsFromNow } from '../../lib/intake/steps';
import type { StudentIntakeGoal } from '../../api/intake';
import { languageName } from '../../lib/intake/languageNames';
import { formatReminderTime, REMINDER_TIMES, type ReminderSetting } from '../../lib/reminder';
import { Chip, ChipRow, Field, Label, LanguageSelect, Option, ProblemText } from './parts';

type Patch = (change: Partial<StudentIntakeDraft>) => void;

function useProblemText() {
  const { t } = useTranslation();
  return (problem: IntakeProblem | null, matches: (field: string) => boolean): string | null =>
    problem && matches(problem.field) ? t(`intake.problem.${problem.code}`) : null;
}

const Gap = ({ size = 20 }: { size?: number }) => <View style={{ height: size }} />;

/* ── Screen 1 · about you ─────────────────────────────── */

export function AboutScreen({ draft, patch, problem }: { draft: StudentIntakeDraft; patch: Patch; problem: IntakeProblem | null }) {
  const { t } = useTranslation();
  const problemText = useProblemText();
  // A locale saved on the web that the app has no strings for (nb) stays on offer.
  const uiOptions: string[] = [...UI_LANGUAGES];
  if (draft.uiLocale && !uiOptions.includes(draft.uiLocale)) uiOptions.push(draft.uiLocale);

  function setExplanationLanguage(code: string) {
    // The native language follows the explanations until the learner sets it apart.
    const followed = draft.nativeLanguage === suggestedNativeLanguage(draft.explanationLanguage);
    patch({ explanationLanguage: code, ...(followed && { nativeLanguage: suggestedNativeLanguage(code) }) });
  }

  function setUiLocale(code: string) {
    patch({ uiLocale: code });
    // The app speaks the chosen language at once — the rest of the questionnaire included.
    if (isUiLanguage(code)) settingsStore.set('uiLanguage', code);
  }

  return (
    <View>
      <Label>{t('intake.about.displayName')}</Label>
      <Gap size={8} />
      <Field
        value={draft.displayName}
        onChangeText={(displayName) => patch({ displayName })}
        placeholder={t('intake.about.displayNamePlaceholder')}
        maxLength={DISPLAY_NAME_MAX}
        testID="intake-name"
      />
      <ProblemText>{problemText(problem, (f) => f === 'displayName')}</ProblemText>
      <Gap />

      <Label hint={t('intake.about.uiLocaleHint')}>{t('intake.about.uiLocale')}</Label>
      <Gap size={8} />
      <ChipRow>
        {uiOptions.map((code) => (
          <Chip
            key={code}
            role="radio"
            label={isUiLanguage(code) ? UI_LANGUAGE_ENDONYMS[code] : code === 'nb' ? 'Norsk bokmål' : code}
            selected={draft.uiLocale === code}
            onPress={() => setUiLocale(code)}
          />
        ))}
      </ChipRow>
      <Gap />

      <Label hint={t('intake.about.explanationHint')}>{t('intake.about.explanationLanguage')}</Label>
      <Gap size={8} />
      <LanguageSelect
        value={draft.explanationLanguage}
        onChange={setExplanationLanguage}
        placeholder={t('intake.about.languagePlaceholder')}
        testID="intake-explanation"
      />
      <ProblemText>{problemText(problem, (f) => f === 'explanationLanguage')}</ProblemText>
      <Gap />

      <Label hint={t('intake.about.nativeHint')}>{t('intake.about.nativeLanguage')}</Label>
      <Gap size={8} />
      <LanguageSelect
        value={draft.nativeLanguage}
        onChange={(nativeLanguage) => patch({ nativeLanguage })}
        placeholder={t('intake.about.languagePlaceholder')}
        testID="intake-native"
      />
      <ProblemText>{problemText(problem, (f) => f === 'nativeLanguage')}</ProblemText>
    </View>
  );
}

/* ── Screen 2 · what you learn ────────────────────────── */

export function LanguagesScreen({
  draft,
  patch,
  problem,
  catalog,
}: {
  draft: StudentIntakeDraft;
  patch: Patch;
  problem: IntakeProblem | null;
  /** Languages with a published public course; `null` — the catalogue could not be read. */
  catalog: string[] | null;
}) {
  const { t, language } = useTranslation();
  const { colors, typography } = useTheme();
  const problemText = useProblemText();
  const chosen = draft.languages.map((l) => l.code);
  // A saved language whose course has gone stays offered — unticking it is the learner's call.
  const offered = [...(catalog ?? []), ...chosen.filter((c) => !(catalog ?? []).includes(c))];

  function toggle(code: string) {
    if (chosen.includes(code)) {
      patch({ languages: draft.languages.filter((l) => l.code !== code) });
    } else {
      patch({
        languages: [...draft.languages, newDraftLanguage(code)],
        languagesOfInterest: draft.languagesOfInterest.filter((c) => c !== code),
      });
    }
  }

  return (
    <View>
      <View style={{ gap: 8 }}>
        {offered.map((code) => (
          <Option
            key={code}
            role="checkbox"
            title={languageName(code, language)}
            selected={chosen.includes(code)}
            onPress={() => toggle(code)}
            testID={`intake-study-${code}`}
          />
        ))}
      </View>
      {catalog === null && (
        // The catalogue is down: any language may be studied rather than nobody getting past.
        <View style={{ gap: 8, marginTop: 8 }}>
          <Text style={[typography.secondary, { color: colors.neutral400 }]}>{t('intake.languages.catalogUnavailable')}</Text>
          <LanguageSelect
            value=""
            onChange={(code) => code && !chosen.includes(code) && toggle(code)}
            placeholder={t('intake.languages.pickLanguage')}
            excluded={chosen}
          />
        </View>
      )}
      <ProblemText>{problemText(problem, (f) => f === 'languages')}</ProblemText>

      <View style={{ height: 1, backgroundColor: colors.neutral800, marginVertical: 20 }} />
      <Label hint={t('intake.languages.otherHint')}>{t('intake.languages.otherTitle')}</Label>
      <Gap size={8} />
      {draft.languagesOfInterest.length > 0 && (
        <>
          <ChipRow>
            {draft.languagesOfInterest.map((code) => (
              <Chip
                key={code}
                label={`${languageName(code, language)}  ✕`}
                selected
                onPress={() => patch({ languagesOfInterest: draft.languagesOfInterest.filter((c) => c !== code) })}
              />
            ))}
          </ChipRow>
          <Gap size={8} />
        </>
      )}
      {draft.languagesOfInterest.length < 10 && (
        <LanguageSelect
          value=""
          onChange={(code) => patch({ languagesOfInterest: [...draft.languagesOfInterest, code] })}
          placeholder={t('intake.languages.addOther')}
          excluded={[...chosen, ...draft.languagesOfInterest, ...(catalog ?? [])]}
        />
      )}
    </View>
  );
}

/* ── Screen 3 · level, per language ───────────────────── */

export function LevelScreen({
  language,
  onChange,
  problem,
}: {
  language: DraftLanguage;
  onChange: (level: IntakeLevel | null) => void;
  problem: IntakeProblem | null;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 8 }}>
      {INTAKE_LEVELS.map((level) => (
        <Option
          key={level}
          title={t(`intake.level.options.${level}.title`)}
          description={t(`intake.level.options.${level}.description`)}
          selected={language.level === level}
          onPress={() => onChange(level)}
          testID={`intake-level-${level}`}
        />
      ))}
      <Option
        title={t('intake.level.unknown.title')}
        description={t('intake.level.unknown.description')}
        selected={language.level === null}
        onPress={() => onChange(null)}
        testID="intake-level-unknown"
      />
      <ProblemText>{problem ? t(`intake.problem.${problem.code}`) : null}</ProblemText>
    </View>
  );
}

/* ── Screen 4 · why, per language ─────────────────────── */

const DEADLINE_MONTHS = [3, 6, 12] as const;

/**
 * Several goals may be chosen (plan 91, П-22): the first chosen is the main one and says so;
 * taking it out makes the next one main. Each goal that needs a detail (exam, work) asks its own.
 */
export function GoalScreen({
  language,
  onChange,
  problem,
}: {
  language: DraftLanguage;
  onChange: (change: Partial<DraftLanguage>) => void;
  problem: IntakeProblem | null;
}) {
  const { t, language: ui } = useTranslation();
  const problemText = useProblemText();
  const goals = language.goals;
  const quick = DEADLINE_MONTHS.map((n) => ({ n, day: monthsFromNow(n) }));
  const otherDay = language.deadline && !quick.some((q) => q.day === language.deadline) ? language.deadline : null;

  function patchGoal(index: number, change: Partial<StudentIntakeGoal>) {
    onChange({ goals: goals.map((g, i) => (i === index ? { ...g, ...change } : g)) });
  }

  return (
    <View>
      <View style={{ gap: 8 }}>
        {LEARNER_GOALS.map((goal) => {
          const isMain = goals[0]?.goal === goal && goals.length > 1;
          const title = t(`intake.goal.options.${goal}`);
          return (
            <Option
              key={goal}
              role="checkbox"
              title={isMain ? `${title} · ${t('intake.goal.main')}` : title}
              selected={goals.some((g) => g.goal === goal)}
              onPress={() => onChange({ goals: toggleGoal(goals, goal) })}
              testID={`intake-goal-${goal}`}
            />
          );
        })}
      </View>
      <ProblemText>{problemText(problem, (f) => f.endsWith('.goals'))}</ProblemText>

      {goals.map((chosen, index) => {
        const details: readonly string[] =
          chosen.goal === 'exam' ? examsFor(language.code) : chosen.goal === 'work' ? WORK_FIELDS : [];
        if (details.length === 0) return null;
        const detailKey = chosen.goal === 'exam' ? 'exams' : 'fields';
        const at = `.goals[${index}]`;
        return (
          <View key={chosen.goal}>
            <Gap />
            <Label>{t(`intake.goal.${detailKey}.label`)}</Label>
            <Gap size={8} />
            <ChipRow>
              {details.map((detail) => (
                <Chip
                  key={detail}
                  role="radio"
                  // Codes come from @ssz/contracts; every one is worded in all three locales.
                  label={t(`intake.goal.${detailKey}.options.${detail}`)}
                  selected={chosen.goalDetail === detail}
                  onPress={() => patchGoal(index, { goalDetail: detail, goalNote: detail === 'other' ? chosen.goalNote : null })}
                  testID={`intake-detail-${detail}`}
                />
              ))}
            </ChipRow>
            <ProblemText>{problemText(problem, (f) => f.endsWith(`${at}.goalDetail`))}</ProblemText>
            {chosen.goalDetail === 'other' && (
              <>
                <Gap size={8} />
                <Field
                  value={chosen.goalNote ?? ''}
                  onChangeText={(goalNote) => patchGoal(index, { goalNote })}
                  placeholder={t(`intake.goal.${detailKey}.otherPlaceholder`)}
                  maxLength={INTAKE_LIMITS.goalNote}
                  testID={`intake-goal-note-${chosen.goal}`}
                />
                <ProblemText>{problemText(problem, (f) => f.endsWith(`${at}.goalNote`))}</ProblemText>
              </>
            )}
          </View>
        );
      })}

      <Gap />
      <Label hint={t('intake.goal.deadline.hint')}>{t('intake.goal.deadline.label')}</Label>
      <Gap size={8} />
      <ChipRow>
        <Chip
          role="radio"
          label={t('intake.goal.deadline.clear')}
          selected={language.deadline === null}
          onPress={() => onChange({ deadline: null })}
        />
        {quick.map(({ n, day }) => (
          <Chip
            key={n}
            role="radio"
            label={n === 12 ? t('intake.goal.deadline.inYear') : t('intake.goal.deadline.inMonths', { n })}
            selected={language.deadline === day}
            onPress={() => onChange({ deadline: day })}
          />
        ))}
        {otherDay && (
          // A date set on the web stays as it was.
          <Chip
            role="radio"
            label={t('intake.goal.deadline.chosen', { date: formatDay(otherDay, ui) })}
            selected
            onPress={() => undefined}
          />
        )}
      </ChipRow>
    </View>
  );
}

function formatDay(day: string, locale: string): string {
  try {
    return new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  } catch {
    return day;
  }
}

/* ── Screen 5 · interests ─────────────────────────────── */

/**
 * The first three chosen topics are main, the rest «also interesting» (plan 91, П-22б) — no limit.
 * The own topic takes its place in the order when typed. Main chips are filled, extra ones outlined.
 */
export function InterestsScreen({ draft, patch, problem }: { draft: StudentIntakeDraft; patch: Patch; problem: IntakeProblem | null }) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const problemText = useProblemText();
  const order = draft.interestNote.trim() ? draft.interestOrder : draft.interestOrder.filter((i) => i !== OWN_INTEREST);
  const rank = (interest: string) => order.indexOf(interest);
  const main = Math.min(order.length, INTAKE_LIMITS.mainInterests);
  const extra = order.length - main;
  const ownIsExtra = rank(OWN_INTEREST) >= INTAKE_LIMITS.mainInterests;

  return (
    <View>
      <Text style={[typography.secondary, { color: colors.neutral400 }]}>
        {t('intake.interests.counter', { used: main, max: INTAKE_LIMITS.mainInterests })}
        {extra > 0 ? ` · ${t('intake.interests.extraCounter', { count: extra })}` : ''}
      </Text>
      <Gap size={10} />
      <ChipRow>
        {LEARNER_INTERESTS.map((interest) => (
          <Chip
            key={interest}
            label={t(`intake.interests.options.${interest}`)}
            selected={rank(interest) >= 0}
            secondary={rank(interest) >= INTAKE_LIMITS.mainInterests}
            onPress={() => patch({ interestOrder: toggleInterest(draft.interestOrder, interest) })}
            testID={`intake-interest-${interest}`}
          />
        ))}
      </ChipRow>
      <ProblemText>{problemText(problem, (f) => f === 'interests' || f === 'extraInterests')}</ProblemText>
      <Gap />
      <Label hint={draft.interestNote.trim() ? t(ownIsExtra ? 'intake.interests.ownExtra' : 'intake.interests.ownMain') : undefined}>
        {t('intake.interests.own')}
      </Label>
      <Gap size={8} />
      <Field
        value={draft.interestNote}
        onChangeText={(interestNote) =>
          patch({ interestNote, interestOrder: withInterestNote(draft.interestOrder, interestNote) })
        }
        placeholder={t('intake.interests.ownPlaceholder')}
        maxLength={INTAKE_LIMITS.interestNote}
        testID="intake-interest-note"
      />
      <ProblemText>{problemText(problem, (f) => f === 'interestNote')}</ProblemText>
    </View>
  );
}

/* ── Screen 6 · rhythm ────────────────────────────────── */

export function RhythmScreen({
  draft,
  patch,
  problem,
  reminder,
  onReminderChange,
  reminderNote,
  inexact = false,
  onAllowExact,
}: {
  draft: StudentIntakeDraft;
  patch: Patch;
  problem: IntakeProblem | null;
  reminder: ReminderSetting;
  /** Turning the reminder on asks for the notification permission (plan 97, Р10). */
  onReminderChange: (next: ReminderSetting) => void;
  /** Why the reminder will not ring (permission refused, no scheduler yet); null — nothing to say. */
  reminderNote: string | null;
  /**
   * Android may ring this reminder up to an hour late: exact alarms are not allowed for the app.
   * One quiet line with a link to the system screen, no dialog (platform plan 91, OQ-136 (b)).
   */
  inexact?: boolean;
  onAllowExact?: () => void;
}) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  // A value set elsewhere (the settings offer 15) stays on offer instead of being silently replaced.
  const options: number[] = [...DAILY_GOAL_OPTIONS];
  if (draft.dailyGoalMin !== null && !options.includes(draft.dailyGoalMin)) {
    options.push(draft.dailyGoalMin);
    options.sort((a, b) => a - b);
  }
  const last = DAILY_GOAL_OPTIONS[DAILY_GOAL_OPTIONS.length - 1];

  return (
    <View>
      <ChipRow>
        {options.map((minutes) => (
          <Chip
            key={minutes}
            role="radio"
            label={minutes === last ? t('intake.rhythm.optionPlus', { minutes }) : t('intake.rhythm.option', { minutes })}
            selected={draft.dailyGoalMin === minutes}
            onPress={() => patch({ dailyGoalMin: minutes })}
            testID={`intake-minutes-${minutes}`}
          />
        ))}
      </ChipRow>
      <Gap size={8} />
      <Text style={[typography.secondary, { color: colors.neutral400 }]}>{t('intake.rhythm.hint')}</Text>
      <ProblemText>{problem ? t(`intake.problem.${problem.code}`) : null}</ProblemText>

      <View style={{ height: 1, backgroundColor: colors.neutral800, marginVertical: 20 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Label hint={t('intake.rhythm.reminderHint')}>{t('intake.rhythm.reminderTitle')}</Label>
        </View>
        <Toggle
          value={reminder.enabled}
          onChange={(enabled) => onReminderChange({ ...reminder, enabled })}
          accessibilityLabel={t('intake.rhythm.reminderTitle')}
        />
      </View>
      {reminder.enabled && (
        <>
          <Gap size={12} />
          <ChipRow>
            {REMINDER_TIMES.map(({ hour, minute }) => (
              <Chip
                key={`${hour}:${minute}`}
                role="radio"
                label={formatReminderTime(hour, minute)}
                selected={reminder.hour === hour && reminder.minute === minute}
                onPress={() => onReminderChange({ ...reminder, hour, minute })}
              />
            ))}
          </ChipRow>
        </>
      )}
      {reminderNote ? (
        <>
          <Gap size={10} />
          <Text style={[typography.secondary, { color: colors.neutral400 }]}>{reminderNote}</Text>
        </>
      ) : reminder.enabled && inexact && onAllowExact ? (
        <>
          <Gap size={10} />
          <Text style={[typography.secondary, { color: colors.neutral400 }]}>
            {t('intake.rhythm.inexact')}{' '}
            <Text
              style={{ color: colors.accent300, textDecorationLine: 'underline' }}
              onPress={onAllowExact}
              accessibilityRole="link"
              testID="intake-reminder-exact"
            >
              {t('intake.rhythm.allowExact')}
            </Text>
          </Text>
        </>
      ) : null}
    </View>
  );
}
