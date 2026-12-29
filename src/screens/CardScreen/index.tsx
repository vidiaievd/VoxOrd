import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SessionHeader } from '../../components/practice';
import { Button, Icon, ProgressTrack, Skeleton } from '../../components/ui';
import { DeepSessionWord } from '../../hooks/useDeepSession';
import { FlashcardMode, useCard } from '../../hooks/useCard';
import { platformLanguage, useWordCheckAccess } from '../../hooks/useWordCheckAccess';
import { useOwnedTracking } from '../../hooks/usePersonalSession';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { Deck } from '../../repositories/DeckRepository';
import { createNativeRecorder } from '../../services/recorder';
import { wordTrainerSource, type TrainerSource } from '../../services/trainerSource';
import { TrainerScreen } from '../ExerciseRunner/PronunciationTrainer';
import { CardStage } from './CardStage';
import { useCardFace } from './faces';
import { CARD_GUTTER, CARD_RADIUS } from './parts';

interface CardScreenProps {
  deck: Deck;
  mode?: FlashcardMode;
  overrideWords?: DeepSessionWord[];
  onBack: () => void;
  onDeepDone?: (weakIds: number[], correctCount: number) => void;
  /** «{i}/{n}» up to the deep session's header, which this screen then leaves to it. */
  onProgress?: (index: number, total: number) => void;
}

/**
 * Self-assessment (Practice §8.2) and the deep session's card phase: the queue, its progress and
 * its end, with one card at a time on a `CardStage`. Inside the deep session (`overrideWords`)
 * the session header belongs to the parent.
 */
export function CardScreen({
  deck,
  mode = 'assessment',
  overrideWords,
  onBack,
  onDeepDone,
  onProgress,
}: CardScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const Face = useCardFace();
  const embedded = !!overrideWords;
  const checks = useWordCheckAccess();
  /** The trainer open over the cards: the card under it stays as it was, turned over (К5). */
  const [training, setTraining] = useState<TrainerSource | null>(null);

  // Only 'assessment' schedules anything: in 'review' mode (Deep Session's
  // flashcard phase) useCard writes nothing at all, and the measured phases
  // that follow are what grade those words.
  const session = useOwnedTracking(deck.id, 'flashcard');
  const {
    word,
    direction,
    example,
    limitReached,
    limit,
    isLoading,
    isEmpty,
    answered,
    total,
    onSwipe,
    onFlip,
  } = useCard(
    deck.id,
    mode,
    overrideWords,
    onDeepDone,
    mode === 'assessment' ? session : undefined,
  );

  useEffect(() => {
    if (total !== null && total > 0) onProgress?.(Math.min(answered + 1, total), total);
  }, [answered, total, onProgress]);

  const counter = total !== null && total > 0 ? `${Math.min(answered + 1, total)}/${total}` : undefined;

  const header = embedded ? null : (
    <>
      <SessionHeader
        title={deck.title}
        leadingLabel={t('common.close')}
        onLeading={onBack}
        counter={counter}
      />
      {total !== null && total > 0 ? (
        <View style={{ paddingHorizontal: CARD_GUTTER }}>
          <ProgressTrack value={answered / total} />
        </View>
      ) : null}
    </>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={embedded ? [] : ['top']}>
        {header}
        <View style={{ flex: 1, paddingTop: 10, paddingHorizontal: CARD_GUTTER }}>
          <Skeleton height={420} radius={CARD_RADIUS} />
        </View>
      </SafeAreaView>
    );
  }

  if (isEmpty) {
    // Inside the deep session an empty queue is reported through `onDeepDone`; this is the
    // set's own «nothing left» (Practice §7.6 look).
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={embedded ? [] : ['top', 'bottom']}>
        {header}
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 28, gap: 14 }}>
          <Icon name="CheckCircle" size={36} color={colors.accent300} />
          <Text
            accessibilityRole="header"
            style={{ fontSize: 26, lineHeight: 30, fontWeight: '500', color: colors.text }}
          >
            {limitReached ? t('card.sessionDone') : t('card.allDone')}
          </Text>
          <Text style={{ fontSize: 14, lineHeight: 20, color: colors.neutral400 }}>
            {limitReached
              ? t('card.sessionDoneDesc', { count: limit })
              : `${t('card.allDoneDesc')} «${deck.title}»`}
          </Text>
        </View>
        <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          <Button block variant="ghost" label={t('card.backToDecks')} onPress={onBack} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={embedded ? ['bottom'] : ['top', 'bottom']}>
      {header}
      {word ? (
        <CardStage
          key={word.id}
          Face={Face}
          word={word}
          direction={direction}
          example={example}
          onSwipe={onSwipe}
          onFlip={onFlip}
          requireFlip={mode === 'review'}
          checks={checks}
          onTrain={words => {
            if (!word.platformItemId) return;
            setTraining(
              wordTrainerSource({
                vocabularyItemId: word.platformItemId,
                language: platformLanguage(word.languageCode ?? 'nb'),
                words,
                onSpent: checks.markSpent,
                onUnavailable: checks.markUnavailable,
              }),
            );
          }}
        />
      ) : null}
      {training ? (
        <TrainerScreen source={training} createPort={createNativeRecorder} onClose={() => setTraining(null)} />
      ) : null}
    </SafeAreaView>
  );
}
