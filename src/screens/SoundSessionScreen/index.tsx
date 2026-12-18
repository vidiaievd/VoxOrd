import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, View } from 'react-native';
import type { SessionResult, SoundRefusal, SoundSession, TakeResult } from '../../api/soundSession';
import type { TakeRecording } from '../../hooks/useSoundSession';
import { Button, Overline, PressableScale, SubScreen } from '../../components/ui';
import { useSoundSession, type TakeNotice } from '../../hooks/useSoundSession';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { radii } from '../../theme/spacing';
import { TheoryButton } from '../../components/pronunciation/TheoryButton';
import { ClipButtons } from './ClipButtons';
import { useWordClips, useWordReference } from './useWordClips';
import { TakeComparison } from './TakeComparison';
import { useTakeRecorder } from './useTakeRecorder';
import { ToneSyllablesChart } from './ToneSyllablesChart';
import {
  eventLine,
  isFramed,
  isSaidAlone,
  lowBudget,
  pairNow,
  promptOf,
  renewalDate,
  shortWord,
  speedIsLesson,
  spentUntil,
  takeWord,
  tonePair,
  toneKeyOf,
  whyLine,
  betweenTonesLine,
  wordSkipped,
} from './soundSessionLogic';
import { useSoundNames } from './useSoundNames';
import { syllableCount, syllablesOfWord } from '../../lib/pronunciationTrainer/syllables';
import { TakeButton } from './TakeButton';

/** Only Norwegian is taught so far (plan 86 §0). */
const LANGUAGE = 'nb';

export interface SoundSessionScreenProps {
  /** The learner chose this sound on its card; the session practises that one. */
  atomId?: string;
  onBack: () => void;
  /** The card of a sound: its hint on a step, its row in the result. */
  onOpenCard: (atomId: string) => void;
}

/**
 * The pronunciation session on the phone (platform plan 86, VoxOrd step 15.3): start → a step
 * (say a word, a pair or a line against the model clip) → the verdict → … → hand in → the ratings.
 * The engine decides everything; this draws its answers (`useSoundSession`).
 */
export function SoundSessionScreen({ atomId, onBack, onOpenCard }: SoundSessionScreenProps) {
  const { t, language } = useTranslation();
  const { colors, typography } = useTheme();
  const s = useSoundSession({ language: LANGUAGE, locale: language });
  const soundName = useSoundNames(atomId === undefined ? [] : [atomId]);
  const { session } = s;
  // «Слово» only for the word of this take: on a pair the other side is not said now (1.8-115).
  const said = takeWord(session?.step ?? null);
  // A step said alone has the word alone as its clip already (plan 91, Ф5 / F1).
  const wordClips = useWordClips(
    session?.attemptId ?? null,
    said === null || session?.step?.framed === false ? [] : [said],
  );
  const recorder = useTakeRecorder({ onCapture: c => s.sendTake(c) });

  const card = {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: 16,
    gap: 12,
  } as const;
  const secondary = [typography.secondary, { color: colors.neutral400 }];
  const strong = [typography.body, { color: colors.text }];

  const frame = (children: React.ReactNode) => (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <SubScreen
        backLabel={t('soundSession.back')}
        onBack={onBack}
        title={t('soundSession.title')}
      >
        {children}
      </SubScreen>
    </SafeAreaView>
  );

  if (s.phase === 'idle' || s.phase === 'starting' || s.phase === 'refused') {
    const code = s.refusal?.code;
    const renews = spentUntil(s.refusal);
    const refused =
      renews !== null
        ? t('soundSession.refused.POOL_EMPTY_UNTIL', { date: renewalDate(renews, language) })
        : code === 'SESSION_LIMIT'
        ? t('soundSession.refused.SESSION_LIMIT')
        : code === 'POOL_EMPTY'
        ? t('soundSession.refused.POOL_EMPTY')
        : code === 'NOT_AVAILABLE'
        ? t('soundSession.refused.NOT_AVAILABLE')
        : t('soundSession.refused.generic');
    const sound = atomId === undefined ? '' : soundName(atomId);
    const chosen = atomId !== undefined;
    const limitReached = s.phase === 'refused' && code === 'SESSION_LIMIT';
    const poolSpent = s.phase === 'refused' && renews !== null;
    // A start with a sound chosen may begin a new session; only without one does it go on with
    // the open session — and that is what is left to do once the day's sessions are spent
    // (the web's rule, 1.8-38; on the phone 1.8-110).
    const continuing = s.resumable && (!chosen || limitReached);
    return frame(
      <View style={card}>
        {!continuing ? <Text style={secondary}>{t('soundSession.start.hint')}</Text> : null}
        {chosen && !continuing ? (
          <Text style={strong}>{t('soundSession.start.chosen', { sound })}</Text>
        ) : null}
        {s.phase === 'refused' ? (
          <Text accessibilityRole="alert" style={strong}>
            {refused}
          </Text>
        ) : null}
        {/* The day's sessions or the month's pool spent and none open: asking again only repeats the refusal. */}
        {!(limitReached && !continuing) && !(poolSpent && !continuing) ? (
          <Button
            block
            size={48}
            busy={s.phase === 'starting'}
            label={
              continuing
                ? t('soundSession.start.resume')
                : s.phase === 'refused'
                ? t('soundSession.refused.retry')
                : chosen
                ? t('soundSession.start.trainSound', { sound })
                : t('soundSession.start.begin')
            }
            onPress={() => {
              void s.start(continuing ? undefined : atomId);
            }}
          />
        ) : null}
      </View>,
    );
  }

  if (s.phase === 'broken') {
    return frame(
      <View style={card} accessibilityRole="alert">
        <Text style={strong}>{t('soundSession.broken.title')}</Text>
        <Text style={secondary}>{t('soundSession.broken.body')}</Text>
        <Button
          block
          size={48}
          label={t('soundSession.broken.reload')}
          onPress={() => {
            void s.reload();
          }}
        />
        <Button
          block
          size={48}
          variant="secondary"
          label={t('soundSession.broken.restart')}
          onPress={s.reset}
        />
      </View>,
    );
  }

  if (s.phase === 'result' && s.result !== null) {
    return frame(
      <ResultCard
        result={s.result}
        again={s.againStatus}
        onAgain={() => {
          void s.again(atomId);
        }}
        onOpenCard={onOpenCard}
      />,
    );
  }

  if (session === null) return null;

  const noticeText = (n: TakeNotice | null): string | null =>
    n === 'uploadFailed'
      ? t('soundSession.notice.uploadFailed')
      : n === 'notReady'
      ? t('soundSession.notice.notReady')
      : n === 'inaudible'
      ? t('soundSession.notice.inaudible')
      : n === 'tryAgain'
      ? t('soundSession.notice.tryAgain')
      : n === 'stale'
      ? t('soundSession.notice.stale')
      : null;

  return frame(
    <>
      {lowBudget(s.budget) ? (
        <Text accessibilityRole="summary" style={secondary}>
          {t('soundSession.start.lowBudget', {
            remaining: Math.floor(s.budget.remainingCredits ?? 0),
            estimated: Math.round(s.budget.estimatedCredits ?? 0),
          })}
        </Text>
      ) : null}
      {s.budget?.payer === 'school' && session.takes === 0 && s.phase === 'step' ? (
        <Text style={[typography.meta, { color: colors.neutral500 }]}>
          {t('soundSession.start.schoolPays')}
        </Text>
      ) : null}
      <Progress session={session} />

      {(s.phase === 'step' || s.phase === 'sending') && session.step !== null ? (
        <View style={card}>
          <StepPrompt session={session} />
          <ClipButtons
            clips={s.clips}
            wordClips={wordClips}
            slowAllowed={!speedIsLesson(session.step)}
            framed={session.step.framed}
          />
          {s.instruction !== null ? (
            <View style={{ gap: 6 }}>
              <Overline>{t('soundSession.step.howTo')}</Overline>
              <Button
                size={36}
                variant="ghost"
                label={t('soundSession.card.open')}
                onPress={() => onOpenCard(s.instruction?.atomId ?? session.step?.atomId ?? '')}
              />
              <Text style={secondary}>{s.instruction.howTo}</Text>
              {s.instruction.drill !== null ? (
                <Text style={secondary}>
                  {t('soundSession.step.drill')}: {s.instruction.drill}
                </Text>
              ) : null}
              {s.instruction.commonError !== null ? (
                <Text style={secondary}>
                  {t('soundSession.step.commonError')}: {s.instruction.commonError}
                </Text>
              ) : null}
              {s.instruction.ukNote !== null ? (
                <Text style={secondary}>{s.instruction.ukNote}</Text>
              ) : null}
            </View>
          ) : null}
          <TheoryButton atomId={s.instruction?.atomId ?? session.step.atomId} />
          {noticeText(s.notice) !== null ? (
            <Text accessibilityRole="alert" style={strong}>
              {noticeText(s.notice)}
            </Text>
          ) : null}
          <TakeButton sending={s.phase === 'sending'} recorder={recorder} />
        </View>
      ) : null}

      {s.phase === 'verdict' && s.take !== null ? (
        <VerdictCard
          take={s.take}
          attemptId={session.attemptId}
          recording={s.recording}
          framed={s.heardOn?.step?.framed ?? true}
          last={session.phase === 'done' || s.take.outcome === 'stopped'}
          onNext={() => {
            void s.next();
          }}
        />
      ) : null}

      {s.phase === 'ending' || s.phase === 'submitting' ? (
        <View style={card}>
          <Text style={strong}>{t('soundSession.ending.title')}</Text>
          <Text style={secondary}>
            {session.doneReason === 'pool_empty' || session.doneReason === 'not_available'
              ? t('soundSession.ending.stopped')
              : session.doneReason === 'take_limit'
              ? t('soundSession.ending.take_limit')
              : t('soundSession.ending.body')}
          </Text>
          {s.refusal !== null ? (
            <Text accessibilityRole="alert" style={secondary}>
              {t('soundSession.ending.retry')}
            </Text>
          ) : null}
          <Button
            block
            size={48}
            busy={s.phase === 'submitting'}
            label={t('soundSession.ending.finish')}
            onPress={() => {
              void s.finish();
            }}
          />
        </View>
      ) : null}
    </>,
  );
}

function Progress({ session }: { session: SoundSession }) {
  const { t } = useTranslation();
  const soundName = useSoundNames(session.sounds.map(sound => sound.atomId));
  const { colors, typography } = useTheme();
  const step = session.step;
  const statusText = (st: SoundSession['sounds'][number]['status']) =>
    st === 'pending'
      ? t('soundSession.status.pending')
      : st === 'open'
      ? t('soundSession.status.open')
      : st === 'passed'
      ? t('soundSession.status.passed')
      : st === 'skipped'
      ? t('soundSession.status.skipped')
      : t('soundSession.status.failed');
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="text" style={[typography.meta, { color: colors.neutral500 }]}>
        {step?.phase === 'diagnostic'
          ? t('soundSession.progress.diagnostic', { n: step.index + 1, total: step.total })
          : t('soundSession.progress.takes', {
              n: Math.min(session.takes + 1, session.maxTakes),
              max: session.maxTakes,
            })}
      </Text>
      {session.sounds.length > 0 ? (
        <View
          accessibilityLabel={t('soundSession.progress.sounds')}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
        >
          {session.sounds.map(sound => (
            <View
              key={sound.atomId}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: sound.status === 'open' ? colors.accentBase : colors.neutral800,
                paddingHorizontal: 10,
                paddingVertical: 3,
              }}
            >
              <Text
                style={[
                  typography.meta,
                  { color: sound.status === 'pending' ? colors.neutral500 : colors.text },
                ]}
              >
                {soundName(sound.atomId)} · {statusText(sound.status)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function StepPrompt({ session }: { session: SoundSession }) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const step = session.step;
  // The word cut into syllables as written, once the word alone says how many it has (plan 91, Ф4 / F3б).
  const said = takeWord(step);
  const aloneRef = useWordReference(session.attemptId, said);
  if (step === null) return null;
  const { key, target } = promptOf(step);
  const half = pairNow(step);
  const tones = tonePair(step);
  const short = shortWord(step);
  const count = aloneRef === null ? null : syllableCount(aloneRef.sounds);
  const syllables =
    said !== null && count !== null && !(step.phase === 'drill' && step.element.kind === 'pair')
      ? syllablesOfWord(said, count)
      : null;
  return (
    <View style={{ gap: 8 }}>
      <Overline>
        {key === 'sayWord'
          ? t('soundSession.step.sayWord')
          : key === 'sayLong'
          ? t('soundSession.step.sayLong')
          : key === 'sayPair'
          ? t('soundSession.step.sayPair')
          : t('soundSession.step.sayPhrase')}
      </Overline>
      {tones !== null ? (
        <View style={{ flexDirection: 'row', gap: 24 }} testID="tone-pair">
          {tones.map((word, i) => (
            <View key={word}>
              <Text style={[typography.h1, { color: colors.text }]}>{word}</Text>
              <Text style={[typography.meta, { color: colors.neutral500 }]}>
                {i === 0 ? t('soundSession.step.tone1') : t('soundSession.step.tone2')}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[typography.h1, { color: colors.text }]}>{target}</Text>
      )}
      {syllables !== null ? (
        <Text testID="step-syllables" style={[typography.body, { color: colors.neutral400 }]}>
          {syllables.join(' · ')}
        </Text>
      ) : null}
      {short !== null ? (
        <Text testID="short-word" style={[typography.secondary, { color: colors.neutral400 }]}>
          {t('soundSession.step.shortForCompare', { word: short })}
        </Text>
      ) : null}
      {half !== null ? (
        <Text style={[typography.body, { color: colors.text }]}>
          {t('soundSession.step.sayPairNow', { word: half })}
        </Text>
      ) : null}
      {/* The sound is said in the word alone, the toneme in its phrase — the screen says which (F1). */}
      {isFramed(step) ? (
        <Text testID="step-frame" style={[typography.secondary, { color: colors.neutral400 }]}>
          {t('soundSession.step.frame')}: {step.sentence}
        </Text>
      ) : isSaidAlone(step) ? (
        <Text testID="step-alone" style={[typography.secondary, { color: colors.neutral400 }]}>
          {t('soundSession.step.alone')}
        </Text>
      ) : null}
    </View>
  );
}

function VerdictCard({
  take,
  attemptId,
  recording,
  framed,
  last,
  onNext,
}: {
  take: TakeResult;
  attemptId: string;
  recording: TakeRecording | null;
  /** The take was of a step in the carrier frame; false — the word alone, so «not heard» speaks of the word. */
  framed: boolean;
  last: boolean;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  // The toneme has its melodies; a phrase has no one word to set against the word alone.
  const word = take.toneme === null ? recording?.word ?? null : null;
  const reference = useWordReference(word === null ? null : attemptId, word);
  const v = take.verdict;
  const headline =
    v === null || !v.measured || v.passed === null
      ? t('soundSession.verdict.unmeasured')
      : v.passed
      ? t('soundSession.verdict.passed')
      : t('soundSession.verdict.missed');
  const tone = toneKeyOf(take.toneme?.verdict);
  const toneText =
    tone === 'like_reference'
      ? t('soundSession.verdict.tone.like_reference')
      : tone === 'other_tone'
      ? t('soundSession.verdict.tone.other_tone')
      : tone === 'unsure'
      ? t('soundSession.verdict.tone.unsure')
      : null;
  // Why nothing was measured (platform plan 91, 1.8-123); a melody between the tonemes has its tone line.
  const why = toneText === null ? whyLine(v, framed) : null;
  const whyText =
    why === 'quiet'
      ? t('soundSession.verdict.why.quiet')
      : why === 'unreadable'
      ? t('soundSession.verdict.why.unreadable')
      : why === 'not_heard'
      ? t('soundSession.verdict.why.not_heard')
      : why === 'not_heard_alone'
      ? t('soundSession.verdict.why.not_heard_alone')
      : why === 'melody_unclear'
      ? t('soundSession.verdict.why.melody_unclear')
      : betweenTonesLine(v, toneText !== null)
      ? t('soundSession.verdict.tone.unsure')
      : null;
  const skipped = wordSkipped(take.events);
  const skippedText =
    skipped === 'unavailable'
      ? t('soundSession.events.word_unavailable')
      : skipped === 'unmeasured'
      ? t('soundSession.events.element_skipped')
      : null;
  const line = eventLine(take.events);
  const lineText =
    line === 'sound_failed'
      ? t('soundSession.events.sound_failed')
      : line === 'sound_passed'
      ? t('soundSession.events.sound_passed')
      : line === 'diagnostic_done'
      ? t('soundSession.events.diagnostic_done')
      : line === 'element_passed'
      ? t('soundSession.events.element_passed')
      : line === 'side_passed'
      ? t('soundSession.events.side_passed')
      : null;
  const fb = take.feedback;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: colors.surface, borderRadius: radii.card, padding: 16, gap: 12 }}
    >
      <Text style={[typography.cardTitle, { color: colors.text }]}>{headline}</Text>
      {toneText !== null ? (
        <Text style={[typography.secondary, { color: colors.neutral400 }]}>{toneText}</Text>
      ) : null}
      {whyText !== null ? (
        <Text style={[typography.secondary, { color: colors.neutral400 }]}>{whyText}</Text>
      ) : null}
      {take.toneme?.syllables != null ? <ToneSyllablesChart syllables={take.toneme.syllables} /> : null}
      {word !== null ? (
        <TakeComparison
          recording={recording}
          reference={reference}
          words={take.feedback?.words ?? []}
          envelope={take.envelope ?? null}
        />
      ) : null}
      {fb !== null && (fb.summary !== '' || fb.items.length > 0) ? (
        <View style={{ gap: 6 }}>
          {fb.summary !== '' ? (
            <Text style={[typography.secondary, { color: colors.neutral400 }]}>{fb.summary}</Text>
          ) : null}
          {fb.items.map((item, i) => (
            <Text key={i} style={[typography.secondary, { color: colors.neutral400 }]}>
              • {item.explanation}
            </Text>
          ))}
        </View>
      ) : null}
      {skippedText !== null ? (
        <Text style={[typography.body, { color: colors.text }]}>{skippedText}</Text>
      ) : null}
      {lineText !== null ? (
        <Text style={[typography.body, { color: colors.text }]}>{lineText}</Text>
      ) : null}
      <Button
        block
        size={48}
        label={last ? t('soundSession.verdict.toEnd') : t('soundSession.verdict.next')}
        onPress={onNext}
      />
    </View>
  );
}

function ResultCard({
  result,
  again,
  onAgain,
  onOpenCard,
}: {
  result: SessionResult;
  again: { state: 'starting' } | { state: 'refused'; refusal: SoundRefusal } | null;
  onAgain: () => void;
  onOpenCard: (atomId: string) => void;
}) {
  const { t, language } = useTranslation();
  const { colors, typography } = useTheme();
  const renews = spentUntil(again?.state === 'refused' ? again.refusal : null);
  const soundName = useSoundNames([...result.sounds.map(sound => sound.atomId), ...result.diagnosticWeak]);
  const rating = (r: SessionResult['sounds'][number]['rating']) =>
    r === 'GOOD'
      ? t('soundSession.result.GOOD')
      : r === 'HARD'
      ? t('soundSession.result.HARD')
      : r === 'AGAIN'
      ? t('soundSession.result.AGAIN')
      : t('soundSession.result.none');
  return (
    <View
      style={{ backgroundColor: colors.surface, borderRadius: radii.card, padding: 16, gap: 12 }}
    >
      <Text style={[typography.cardTitle, { color: colors.text }]}>{t('soundSession.result.title')}</Text>
      {result.sounds.length === 0 ? (
        <Text style={[typography.secondary, { color: colors.neutral400 }]}>
          {t('soundSession.result.empty')}
        </Text>
      ) : (
        <>
          {/* No sound rated (every word was left unmeasured): «0 % passed» would read as a failure it was not. */}
          {result.score !== null && result.sounds.some(sound => sound.rating !== null) ? (
            <Text style={[typography.secondary, { color: colors.neutral400 }]}>
              {t('soundSession.result.score', { score: Math.round(result.score) })}
            </Text>
          ) : null}
          {result.sounds.map(sound => (
            <PressableScale
              key={sound.atomId}
              accessibilityRole="button"
              accessibilityLabel={`${t('soundSession.card.open')}: ${soundName(sound.atomId)}`}
              onPress={() => onOpenCard(sound.atomId)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              {/* Name and counts stack on the left and wrap; the rating keeps the right edge
                  (three texts in one row ran off a phone screen). */}
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={[typography.body, { color: colors.accent300 }]}>
                  {soundName(sound.atomId)}
                </Text>
                <Text style={[typography.meta, { color: colors.neutral500 }]}>
                  {t('soundSession.result.passes', { n: sound.passes })} ·{' '}
                  {t('soundSession.result.fails', { n: sound.fails })}
                </Text>
              </View>
              <Text
                style={[
                  typography.body,
                  { color: colors.text, textAlign: 'right', flexShrink: 1, maxWidth: '45%' },
                ]}
              >
                {rating(sound.rating)}
              </Text>
            </PressableScale>
          ))}
          <Text style={[typography.meta, { color: colors.neutral500 }]}>
            {t('soundSession.result.cardsNote')}
          </Text>
        </>
      )}
      {result.diagnosticWeak.length > 0 ? (
        <Text style={[typography.secondary, { color: colors.neutral400 }]}>
          {t('soundSession.result.weak')}: {result.diagnosticWeak.map(soundName).join(', ')}
        </Text>
      ) : null}
      {again?.state === 'refused' && again.refusal.code === 'SESSION_LIMIT' ? (
        // The day's sessions are spent (1.8-102): no button that can only be refused.
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          {t('soundSession.result.dayDone')}
        </Text>
      ) : (
        <>
          {again?.state === 'refused' ? (
            <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
              {renews !== null
                ? t('soundSession.refused.POOL_EMPTY_UNTIL', { date: renewalDate(renews, language) })
                : again.refusal.code === 'POOL_EMPTY'
                ? t('soundSession.refused.POOL_EMPTY')
                : again.refusal.code === 'NOT_AVAILABLE'
                ? t('soundSession.refused.NOT_AVAILABLE')
                : t('soundSession.refused.generic')}
            </Text>
          ) : null}
          {renews === null ? (
            <Button
              block
              size={48}
              variant="secondary"
              busy={again?.state === 'starting'}
              label={t('soundSession.result.again')}
              onPress={onAgain}
            />
          ) : null}
        </>
      )}
    </View>
  );
}
