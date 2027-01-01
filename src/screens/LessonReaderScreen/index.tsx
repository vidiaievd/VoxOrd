import React, { useCallback, useEffect, useMemo } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from '../../i18n';
import { useTranslationLanguage } from '../../hooks/useAccountPrefs';
import { useTheme } from '../../providers/ThemeProvider';
import { useModal } from '../../providers/ModalProvider';
import { useLessonReader } from '../../hooks/useLessonReader';
import { useMarkLessonRead } from '../../hooks/useMarkLessonRead';
import { useNextStep } from '../../hooks/useNextStep';
import { useUnitNumber } from '../../hooks/useUnitNumber';
import type { Screen } from '../../navigation/screens';
import { useRuleUnits } from '../../hooks/useRuleUnits';
import { useSwrResource } from '../../hooks/useSwrResource';
import { lessonSpansResource } from '../../lib/courseResources';
import type { LessonTextSpan } from '../../api/lessons';
import { buildGlossaryIndex } from '../../utils/tokenizeGlossary';
import { ParagraphView } from './ParagraphView';
import { DialogueView } from './DialogueView';
import { AudioLessonView } from './AudioLessonView';
import { NarrationBar } from './NarrationBar';
import { RelatedMaterial } from './RelatedMaterial';
import { useNarration, useNarrationId } from '../../hooks/useNarration';
import { useDialoguePlayer } from '../../hooks/useDialoguePlayer';
import { wordCaptureQueueStore } from '../../store/wordCaptureQueueStore';
import { settingsStore, READER_FONT_SIZES } from '../../store/settingsStore';
import { syncMyWords } from '../../lib/myWordsSync';
import { paragraphTones } from '../../lib/text/narrationProgress';
import { useSettings } from '../../hooks/useSettings';
import { Button, NavHeader, Spinner } from '../../components/ui';
import { LessonSentenceDrill } from '../../components/prosody/LessonSentenceDrill';
import { ProsodyControls } from '../../components/prosody/ProsodyControls';
import { ProsodyLegend } from '../../components/prosody/ProsodyLegend';
import { useLessonProsody, useProsodySettings, wantsProsody } from '../../hooks/useProsody';
import { hasPhraseMarks } from '../../lib/prosody/phraseMarks';
import { ReaderCaptureContext, type ReaderCapture } from './captureContext';
import { TheoryButton } from '../../components/pronunciation/TheoryButton';
import { teachesTheory } from '../../lib/pronunciationTheory/theory';

interface LessonReaderScreenProps {
  lessonId: string;
  courseId: string;
  /** The unit the text belongs to — its number is the header's parent label. */
  unitId: string;
  onBack: () => void;
  /**
   * Go on to the exercises this text leads into — the button at the end of the text, the
   * way a grammar rule leads into its practice. Absent when there are none, and the button
   * then closes the reader instead.
   */
  onPractice?: () => void;
  /** The exercises `onPractice` opens. */
  practiceIds?: readonly string[];
  /**
   * The text was read before. Then the button stays pinned under the text, a way straight
   * on; a text not read yet has it only at its end, past the last paragraph — reaching it is
   * the reading.
   */
  alreadyRead?: boolean;
  /** Opens a grammar rule the text names; Back comes back to the text. */
  onOpenRule: (ruleId: string, unitId: string) => void;
  /** Runs the exercises written to this text. */
  onOpenExercises: (exerciseIds: string[]) => void;
  /** Opens the unit's next step — «Next» under an explanation. */
  onOpen: (screen: Screen) => void;
}

const NO_IDS: readonly string[] = [];

/** How often a dialogue asks where the recording is, to show the line sounding. */
const DIALOGUE_POLL_MS = 200;

export function LessonReaderScreen({
  lessonId,
  courseId,
  unitId,
  onBack,
  onPractice,
  practiceIds = NO_IDS,
  alreadyRead = false,
  onOpenRule,
  onOpenExercises,
  onOpen,
}: LessonReaderScreenProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const { show } = useModal();
  const { readerFontSize } = useSettings();
  const unitNumber = useUnitNumber(courseId, unitId);
  const { status, data, error, refresh } = useLessonReader(lessonId, courseId);
  const { status: markStatus, error: markError, markAsRead } = useMarkLessonRead(lessonId);
  // An explanation is about the course, not a text to study: no recording, no pronunciation,
  // and it leads to the unit's next step rather than to exercises.
  const isGuide = data?.kind === 'guide';
  // A conversation to understand by ear: played line by line, without pronunciation or colours.
  const isDialogue = data?.kind === 'dialogue';
  const next = useNextStep({ unitId, courseId }, 'lesson', lessonId);
  // A text's recording, when it has one (plan 74 narrates texts into it). Looked for only on
  // a text and a dialogue: an audio lesson's whole screen is its recording already.
  const mediaIds = data && (data.kind === 'text' || isDialogue) ? data.mediaIds : NO_IDS;
  const narrationId = useNarrationId(mediaIds);
  const narration = useNarration(narrationId, isDialogue ? DIALOGUE_POLL_MS : undefined);
  // Pronunciation under the text — Norwegian only, fetched once the learner leaves «Meaning».
  const prosodySettings = useProsodySettings();
  const prosodyAvailable =
    data?.kind === 'text' && (data.targetLanguage === 'nb' || data.targetLanguage === 'no');
  const prosodyLayers = useLessonProsody(
    lessonId,
    data?.variantId ?? undefined,
    prosodyAvailable && wantsProsody(prosodySettings.mode),
  );
  // «By sentence» replaces the paragraphs with the sentence card (7f); the other modes draw in place.
  const drawnLens = prosodySettings.mode === 'text' ? prosodySettings.lens : null;
  const glossaryIndex = useMemo(
    () => buildGlossaryIndex(data?.glossary ?? []),
    [data?.glossary],
  );
  // The author's notes on the text's phrases and grammar; the text never waits for them.
  const spansResource = useMemo(
    () =>
      data?.kind === 'text' && data.variantId
        ? lessonSpansResource(lessonId, data.variantId)
        : null,
    [lessonId, data?.kind, data?.variantId],
  );
  const spans = useSwrResource<LessonTextSpan[]>(
    spansResource?.key ?? null,
    () => spansResource!.load(),
  ).data;
  const spansByParagraph = useMemo(() => {
    const byIndex = new Map<number, LessonTextSpan[]>();
    for (const span of spansResource ? (spans ?? []) : []) {
      const list = byIndex.get(span.paragraphIndex) ?? [];
      list.push(span);
      byIndex.set(span.paragraphIndex, list);
    }
    return byIndex;
  }, [spansResource, spans]);
  const ruleUnits = useRuleUnits(
    (spans ?? []).flatMap(span => (span.kind === 'grammar' && span.refId ? [span.refId] : [])),
    unitId,
    courseId,
  );
  const openSpan = useCallback(
    (span: LessonTextSpan) => {
      const ruleUnit = span.refId ? ruleUnits.get(span.refId) : undefined;
      show({
        type: 'annotation',
        span,
        courseId,
        ...(span.kind === 'grammar' && ruleUnit
          ? { onOpenRule: () => onOpenRule(span.refId!, ruleUnit) }
          : {}),
      });
    },
    [ruleUnits, show, courseId, onOpenRule],
  );

  // Words can be added to «My words» once the text's language is known.
  const capture = useMemo<ReaderCapture | null>(
    () =>
      data?.targetLanguage
        ? {
            targetLanguage: data.targetLanguage,
            variantId: data.variantId ?? null,
            paragraphIndex: null,
          }
        : null,
    [data?.targetLanguage, data?.variantId],
  );

  const paragraphs = useMemo(() => data?.paragraphs ?? [], [data?.paragraphs]);
  const dialogue = useDialoguePlayer({ paragraphs, mediaIds, narration });
  const tones = useMemo(
    () =>
      paragraphTones(
        paragraphs.map(p => p.target.length),
        {
          started: narration.status === 'playing' || narration.status === 'paused',
          position: narration.position,
          duration: narration.duration,
        },
      ),
    [paragraphs, narration.status, narration.position, narration.duration],
  );

  // Words added while offline go out when a text is opened with a connection again.
  const translationLanguage = useTranslationLanguage();
  useEffect(() => {
    wordCaptureQueueStore
      .flush()
      .then((delivered) => (delivered.size > 0 ? syncMyWords(translationLanguage) : undefined))
      .catch(() => undefined);
  }, [translationLanguage]);

  const openTextSize = () =>
    show({
      type: 'picker',
      title: t('lessonReader.textSize'),
      current: readerFontSize,
      closeLabel: t('common.close'),
      options: READER_FONT_SIZES.map(size => ({
        value: size,
        label: `${{ 15: t('lessonReader.textSizeSmall'), 17: t('lessonReader.textSizeMedium'), 20: t('lessonReader.textSizeLarge') }[size]} · ${size}`,
      })),
      onSelect: (size: (typeof READER_FONT_SIZES)[number]) => {
        settingsStore.set('readerFontSize', size).catch(() => undefined);
      },
    });

  /*
    Reaching the end of the text is what marks it read. Going on to the exercises does not
    wait on that mark: a lost request is progress to retry another time, not a reason to keep
    the learner from the practice. Closing does wait, so a failure is shown where it happened.
  */
  const handleFinish = async () => {
    if (isGuide && next.screen) {
      markAsRead().catch(() => undefined);
      onOpen(next.screen);
      return;
    }
    if (onPractice) {
      markAsRead().catch(() => undefined);
      onPractice();
      return;
    }
    const ok = await markAsRead();
    if (ok) onBack();
  };

  const related = (
    <RelatedMaterial
      lessonId={lessonId}
      unitId={unitId}
      courseId={courseId}
      practiceIds={practiceIds}
      onOpenRule={onOpenRule}
      onOpenExercises={ids => {
        markAsRead().catch(() => undefined);
        onOpenExercises(ids);
      }}
    />
  );

  const finishControls = (
    <View style={{ gap: 8 }}>
      {markStatus === 'error' && (
        <Text style={[typography.secondary, { color: colors.neutral400, textAlign: 'center' }]}>
          {markError?.message}
        </Text>
      )}
      <Button
        block
        size={48}
        variant="primary"
        label={
          isGuide
            ? next.label
            : onPractice
              ? t('lessonReader.toExercises')
              : t('lessonReader.finish')
        }
        disabled={markStatus === 'submitting'}
        onPress={handleFinish}
      />
    </View>
  );

  const centered = { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 8 } as const;
  const title = data?.displayTitle ?? data?.title ?? t('lessonReader.title');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <NavHeader
        parentLabel={unitNumber ? t('lessonReader.back', { n: unitNumber }) : t('lessonReader.title')}
        onBack={onBack}
        right={
          data?.kind === 'text' || isGuide || isDialogue
            ? {
                icon: 'TextAa',
                accessibilityLabel: t('lessonReader.textSize'),
                onPress: openTextSize,
              }
            : undefined
        }
      />

      {!isGuide && !isDialogue && teachesTheory(data?.targetLanguage) ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
          <TheoryButton />
        </View>
      ) : null}

      {status === 'loading' && (
        <View style={centered}>
          <Spinner size={24} color={colors.neutral400} />
        </View>
      )}

      {status === 'error' && (
        <View style={centered}>
          <Text style={[typography.cardTitleMedium, { color: colors.text, textAlign: 'center' }]}>
            {t('lessonReader.loadError')}
          </Text>
          <Text style={[typography.body, { color: colors.neutral400, textAlign: 'center' }]}>
            {error?.message}
          </Text>
          <Button variant="secondary" size={44} label={t('courses.retry')} onPress={refresh} />
        </View>
      )}

      {status === 'loaded' && data && data.kind !== 'text' && data.kind !== 'audio' && !isGuide && !isDialogue && (
        <View style={centered}>
          <Text style={[typography.cardTitleMedium, { color: colors.text, textAlign: 'center' }]}>
            {t('lessonReader.unsupportedKind')}
          </Text>
        </View>
      )}

      {status === 'loaded' && data && data.kind === 'audio' && (
        <AudioLessonView lessonId={lessonId} data={data} onFinished={onBack} related={related} />
      )}

      {status === 'loaded' && data && (data.kind === 'text' || isGuide || isDialogue) && (
        <>
          {narrationId ? <NarrationBar narration={isDialogue ? dialogue.bar : narration} /> : null}
          <ReaderCaptureContext.Provider value={capture}>
            <ScrollView
              contentContainerStyle={{
                paddingTop: 18,
                paddingHorizontal: 20,
                paddingBottom: 24,
                gap: 14,
              }}
            >
              <Text style={{ ...typography.h1, fontSize: 24, lineHeight: 30, letterSpacing: -0.2, color: colors.text }}>
                {title}
              </Text>
              {prosodyAvailable && (
                <ProsodyControls
                  mode={prosodySettings.mode}
                  lens={prosodySettings.lens}
                  legend={prosodySettings.legend}
                  melody={hasPhraseMarks(Object.values(prosodyLayers ?? {}).map(p => p.layer))}
                  sentences
                  onChange={next => {
                    prosodySettings.setMode(next.mode).catch(() => undefined);
                    prosodySettings.setLens(next.lens).catch(() => undefined);
                    prosodySettings.setLegend(next.legend).catch(() => undefined);
                  }}
                />
              )}
              {prosodyAvailable && drawnLens !== null && prosodySettings.legend && (
                <ProsodyLegend lens={drawnLens} />
              )}
              {prosodyAvailable && prosodySettings.mode === 'sentences' && prosodyLayers && (
                <>
                  {prosodySettings.legend && <ProsodyLegend lens={prosodySettings.lens} />}
                  <LessonSentenceDrill layers={prosodyLayers} lens={prosodySettings.lens} />
                </>
              )}
              {isDialogue ? (
                <DialogueView
                  paragraphs={paragraphs}
                  glossary={data.glossary}
                  player={dialogue}
                  fontSize={readerFontSize}
                />
              ) : (
                // Its own box, so the page's gap between sections does not part the paragraphs.
                <View style={isGuide ? undefined : { gap: 14 }}>
                  {paragraphs.map((paragraph, i) => (
                    <ParagraphView
                      compact={isGuide}
                      key={i}
                      paragraph={paragraph}
                      paragraphIndex={i}
                      glossaryIndex={glossaryIndex}
                      spans={spansByParagraph.get(i)}
                      onOpenSpan={openSpan}
                      textStyle={{ fontSize: readerFontSize, tone: tones[i] ?? 'plain' }}
                      prosody={
                        drawnLens !== null && prosodyLayers?.[i]?.text === paragraph.target
                          ? { lens: drawnLens, data: prosodyLayers[i]! }
                          : null
                      }
                    />
                  ))}
                </View>
              )}
              {paragraphs.length === 0 && (
                <Text style={[typography.body, { color: colors.neutral400, textAlign: 'center' }]}>
                  {t('lessonReader.noContent')}
                </Text>
              )}
              {isGuide ? null : related}
              {!alreadyRead && !isGuide && <View style={{ marginTop: 14 }}>{finishControls}</View>}
            </ScrollView>
          </ReaderCaptureContext.Provider>
          {(alreadyRead || isGuide) && (
            <View
              style={{
                paddingHorizontal: 18,
                paddingTop: 12,
                paddingBottom: 14,
                borderTopWidth: 1,
                borderTopColor: colors.neutral800,
              }}
            >
              {finishControls}
            </View>
          )}
        </>
      )}
    </SafeAreaView>
  );
}
