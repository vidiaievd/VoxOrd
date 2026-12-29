import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../../../../components/ui';
import { useCardMic } from '../../../../hooks/useCardMic';
import { useClipPlayer } from '../../../../hooks/useClipPlayer';
import { useConnectivity } from '../../../../hooks/useConnectivity';
import type { WordChecks } from '../../../../hooks/useWordCheckAccess';
import { useCardSound } from '../../../../hooks/useWordSound';
import { useTranslation } from '../../../../i18n';
import { shownPartOfSpeech, withArticle } from '../../../../lib/cardText';
import { partOfSpeechLabel } from '../../../../lib/partOfSpeech';
import type { ScoredWord } from '../../../../lib/wordScore';
import { useTheme } from '../../../../providers/ThemeProvider';
import type { PronunciationWord } from '../../../../repositories/PronunciationRepository';
import { CardMicResult } from '../../../CardScreen/parts/CardMicResult';

const TAKE = 'take';

/**
 * One word of the pronunciation mode. Mounted anew for each: leaving it drops its take, its sound
 * and whatever was being checked.
 */
export function PronunciationStage({
  word,
  checks,
  onRecording,
  onScored,
  onTrain,
}: {
  word: PronunciationWord;
  checks: WordChecks;
  onRecording: (recording: boolean) => void;
  onScored: (wordId: number, clear: boolean) => void;
  onTrain: (words: ScoredWord[]) => void;
}) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const offline = useConnectivity() === 'offline';
  const sample = useCardSound(
    { key: word.id, text: word.word, language: word.languageCode, audioMediaId: word.audioMediaId },
    true,
  );
  const own = useClipPlayer();
  const mic = useCardMic({
    vocabularyItemId: word.platformItemId,
    language: word.languageCode,
    checks,
    byEar: true,
    // Nothing of the phone's own may get into the take.
    silence: () => {
      sample.cancel();
      own.stop();
    },
  });
  const recording = mic.phase === 'rec';
  const working = mic.phase === 'sending' || mic.phase === 'checking';
  const { score, take } = mic;

  useEffect(() => {
    if (!recording) return;
    onRecording(true);
    return () => onRecording(false);
  }, [recording, onRecording]);

  useEffect(() => {
    if (score !== null) onScored(word.id, !score.weak);
  }, [score, word.id, onScored]);

  const pos = shownPartOfSpeech(word);
  const quiet = [typography.secondary, { color: colors.neutral500 }];
  const action = recording ? 'exerciseRunner.readAloud.trainer.stop' : mic.checked ? 'card.say.sayAndCheck' : 'modes.recordYourself';

  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={{ fontSize: 32, lineHeight: 38, fontWeight: '500', color: colors.text }}>
          {withArticle(word)}
        </Text>
        <Text style={{ fontSize: 20, lineHeight: 26, color: colors.text }}>{word.translation}</Text>
        {pos ? <Text style={quiet}>{partOfSpeechLabel(pos, t)}</Text> : null}
      </View>

      {sample.canSay ? (
        <Button
          variant="secondary"
          icon="SpeakerHigh"
          label={t('reviewSession.listen')}
          disabled={recording}
          onPress={() => {
            own.stop();
            sample.say();
          }}
        />
      ) : null}
      <Button
        icon={recording ? 'Stop' : 'Microphone'}
        label={t(action)}
        busy={working}
        onPress={mic.press}
      />
      {take !== null && !recording && !working ? (
        <Button
          variant="ghost"
          icon={own.anyPlaying ? 'Stop' : 'Play'}
          label={t('modes.hearYourself')}
          onPress={() => {
            if (own.anyPlaying) return own.stop();
            sample.cancel();
            void own.play({ id: TAKE, url: take.path });
          }}
        />
      ) : null}

      {!mic.checked && !working && !checks.asking && mic.note === null && score === null ? (
        <Text style={quiet}>{t(offline ? 'modes.byEarOffline' : 'modes.byEar')}</Text>
      ) : null}
      <CardMicResult
        mic={mic}
        onTrain={
          score
            ? () => {
                sample.cancel();
                own.stop();
                onTrain(score.words);
              }
            : undefined
        }
      />
    </View>
  );
}
