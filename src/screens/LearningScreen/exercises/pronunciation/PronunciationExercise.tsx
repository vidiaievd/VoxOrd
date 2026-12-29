import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SessionHeader, StatStrip } from '../../../../components/practice';
import { Button, Spinner } from '../../../../components/ui';
import { useTranslation } from '../../../../i18n';
import { useTheme } from '../../../../providers/ThemeProvider';
import {
  getPronunciationWords,
  type PronunciationWord,
} from '../../../../repositories/PronunciationRepository';
import { createNativeRecorder } from '../../../../services/recorder';
import { wordTrainerSource, type TrainerSource } from '../../../../services/trainerSource';
import { platformLanguage, useWordCheckAccess } from '../../../../hooks/useWordCheckAccess';
import type { ScoredWord } from '../../../../lib/wordScore';
import { TrainerScreen } from '../../../ExerciseRunner/PronunciationTrainer';
import { ModeShell } from '../../ModeShell';
import { resultTitleKey } from '../../SessionResultsScreen';
import { PronunciationStage } from './PronunciationStage';

interface PronunciationExerciseProps {
  deckId: number;
  onBack: () => void;
}

/**
 * The «Pronunciation» mode of a set (platform plan 106, К6): a word, its sample, the learner's
 * take, the same score as on a card and the same trainer. Without network or credits the take is
 * only listened to, and there is no score. Nothing here moves a word's repetition (Р7).
 */
export function PronunciationExercise({ deckId, onBack }: PronunciationExerciseProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const checks = useWordCheckAccess({ experiment: false });
  const [words, setWords] = useState<PronunciationWord[] | null>(null);
  const [index, setIndex] = useState(0);
  const [recording, setRecording] = useState(false);
  /** Whether each word's last scored take was clear all through. */
  const [clear, setClear] = useState<Record<number, boolean>>({});
  const [done, setDone] = useState(false);
  const [training, setTraining] = useState<TrainerSource | null>(null);

  useEffect(() => {
    let live = true;
    getPronunciationWords(deckId).then(
      found => {
        if (live) setWords(found);
      },
      error => {
        console.warn('[Pronunciation] The words were not read:', error);
        if (live) setWords([]);
      },
    );
    return () => {
      live = false;
    };
  }, [deckId]);

  const onScored = useCallback(
    (wordId: number, isClear: boolean) => setClear(all => ({ ...all, [wordId]: isClear })),
    [],
  );

  if (words === null) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <Spinner size={28} color={colors.accent300} />
      </View>
    );
  }

  if (words.length === 0) {
    return (
      <ModeShell title={t('modes.pronunciation')} empty onBack={onBack}>
        {null}
      </ModeShell>
    );
  }

  const scored = Object.values(clear);
  const clearCount = scored.filter(Boolean).length;

  if (done) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
        <View style={{ flex: 1, paddingTop: 28, paddingHorizontal: 20, gap: 18 }}>
          <Text accessibilityRole="header" style={{ fontSize: 26, lineHeight: 30, fontWeight: '500', color: colors.text }}>
            {t(resultTitleKey(clearCount / scored.length))}
          </Text>
          <StatStrip items={[{ value: `${clearCount}/${scored.length}`, label: t('modes.saidClearly'), accent: true }]} />
        </View>
        <View style={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: 12 }}>
          <Button block label={t('results.done')} onPress={onBack} />
        </View>
      </SafeAreaView>
    );
  }

  const word = words[index]!;
  const isLast = index + 1 >= words.length;
  const next = () => {
    if (!isLast) setIndex(index + 1);
    // With nothing scored there is no result to show.
    else if (scored.length > 0) setDone(true);
    else onBack();
  };
  const train = (scoredWords: ScoredWord[]) => {
    if (!word.platformItemId) return;
    setTraining(
      wordTrainerSource({
        vocabularyItemId: word.platformItemId,
        language: platformLanguage(word.languageCode ?? 'nb'),
        words: scoredWords,
        onSpent: checks.markSpent,
        onUnavailable: checks.markUnavailable,
      }),
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <SessionHeader
        title={t('modes.pronunciation')}
        leadingLabel={t('common.close')}
        onLeading={onBack}
        counter={`${index + 1}/${words.length}`}
      />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
        <PronunciationStage
          key={word.id}
          word={word}
          checks={checks}
          onRecording={setRecording}
          onScored={onScored}
          onTrain={train}
        />
      </ScrollView>
      <View style={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Button
          block
          variant="secondary"
          disabled={recording}
          label={t(isLast ? 'results.done' : 'modes.nextWord')}
          onPress={next}
        />
      </View>
      {training ? (
        <TrainerScreen source={training} createPort={createNativeRecorder} onClose={() => setTraining(null)} />
      ) : null}
    </SafeAreaView>
  );
}
