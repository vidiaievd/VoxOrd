import React from 'react';
import { Text, View } from 'react-native';
import { Button } from '../../../components/ui';
import type { CardMic, CardMicNote } from '../../../hooks/useCardMic';
import { useTranslation } from '../../../i18n';
import { useTheme } from '../../../providers/ThemeProvider';

const NOTES = {
  nothingHeard: 'exerciseRunner.readAloud.trainer.nothingHeard',
  micDenied: 'exerciseRunner.readAloud.trainer.micDenied',
  micMissing: 'exerciseRunner.readAloud.trainer.micMissing',
  failed: 'exerciseRunner.readAloud.trainer.failed',
  wordLimit: 'card.say.wordLimit',
  spent: 'card.say.checksSpent',
} as const satisfies Record<CardMicNote, string>;

/**
 * What came of saying the word, under it (platform plan 106, К4): «54 out of 100» — how close, not
 * a percentage — and the unclear sound; of an expression, its words with the weak ones underlined.
 */
export function CardMicResult({
  mic,
  onTrain,
  quietColor,
}: {
  mic: CardMic;
  onTrain?: () => void;
  /** For a ground `neutral500` does not read on. */
  quietColor?: string;
}) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const quiet = [typography.secondary, { color: quietColor ?? colors.neutral500 }];

  if (mic.phase === 'rec') {
    return <Text style={[typography.secondary, { color: colors.accent300 }]}>{t('card.say.listening')}</Text>;
  }
  if (mic.note !== null) {
    return (
      <Text accessibilityLiveRegion="polite" style={quiet}>
        {t(NOTES[mic.note])}
      </Text>
    );
  }
  const { score } = mic;
  if (score === null) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12 }}>
        <Text style={[typography.body, { color: colors.text }]}>{t('card.say.score', { score: score.score })}</Text>
        {score.weakSound !== null ? (
          <Text style={quiet}>{t('card.say.weakSound', { sound: score.weakSound })}</Text>
        ) : null}
      </View>
      {score.words.length > 1 ? (
        <Text style={quiet}>
          {score.words.map((w, i) => (
            <React.Fragment key={i}>
              {i > 0 ? ' ' : ''}
              <Text
                testID={w.weak ? 'weak-word' : undefined}
                style={w.weak ? { color: colors.text, textDecorationLine: 'underline' } : undefined}
              >
                {w.text}
              </Text>
            </React.Fragment>
          ))}
        </Text>
      ) : null}
      {score.weak && onTrain ? (
        <Button variant="secondary" size={36} label={t('card.say.train')} onPress={onTrain} />
      ) : null}
    </View>
  );
}
