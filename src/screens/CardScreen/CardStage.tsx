import React, { useCallback, useState } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { Word } from '../../db/words';
import type { CardExample, SwipeDirection } from '../../hooks/useCard';
import { useCardMic } from '../../hooks/useCardMic';
import { useCardSwipe } from '../../hooks/useCardSwipe';
import type { WordChecks } from '../../hooks/useWordCheckAccess';
import { useCardSound } from '../../hooks/useWordSound';
import { useTranslation } from '../../i18n';
import type { CardDirection } from '../../lib/cardDirection';
import type { ScoredWord } from '../../lib/wordScore';
import { useTheme } from '../../providers/ThemeProvider';
import type { CardFace } from './faces';
import { CARD_GUTTER, CardFooter } from './parts';

interface CardStageProps {
  /** What the card looks like; everything it does is here. */
  Face: CardFace;
  word: Word;
  /** `reverse`: the meaning first, the word is the answer (platform plan 106, К2). */
  direction?: CardDirection;
  example?: CardExample | null;
  onSwipe: (direction: SwipeDirection) => void | Promise<void>;
  onFlip: () => void;
  /** No swipe until the answer has been seen. The buttons wait for it always. */
  requireFlip?: boolean;
  /** Whether a word may be said and checked now (platform plan 106, К4). */
  checks: WordChecks;
  /** Opens the trainer on the words just scored; without it «Practise» is not offered. */
  onTrain?: (words: ScoredWord[]) => void;
}

/**
 * One card of the self-assessment and the buttons under it: the answer opened by a tap or the
 * button, the verdict by a swipe or a button, the word's sound and the learner's own voice. How it
 * looks is the `Face`'s. Mount it anew for every word (`key`).
 *
 * While the learner is recorded the card neither moves nor turns (К4); once the take is on its way
 * they may go on, and the take goes with the card.
 */
export function CardStage({
  Face,
  word,
  direction = 'forward',
  example = null,
  onSwipe,
  onFlip,
  requireFlip,
  checks,
  onTrain,
}: CardStageProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [revealed, setRevealed] = useState(false);

  const { cancel, canSay, say } = useCardSound(
    { key: word.id, text: word.word, language: word.languageCode, audioMediaId: word.audioMediaId },
    revealed,
  );
  const mic = useCardMic({
    vocabularyItemId: word.platformItemId,
    language: word.languageCode,
    checks,
    silence: cancel,
  });
  const recording = mic.phase === 'rec';

  const { gesture, cardStyle, rightStyle, leftStyle, leave } = useCardSwipe({
    held: recording || (!!requireFlip && !revealed),
    // The word of a card on its way out is not heard any more (plan 106, Р1).
    onLeaving: cancel,
    onSwipe,
  });

  const turn = useCallback(() => {
    if (recording) return;
    if (!revealed) onFlip();
    setRevealed(prev => !prev);
  }, [recording, revealed, onFlip]);

  const { score } = mic;
  const train =
    onTrain && score
      ? () => {
          // The word's own sound must not play over the trainer's.
          cancel();
          onTrain(score.words);
        }
      : undefined;
  const reverse = direction === 'reverse';

  return (
    <View style={{ flex: 1 }}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[{ flex: 1, marginTop: 10, marginHorizontal: CARD_GUTTER }, cardStyle]}>
          <Face
            word={word}
            reverse={reverse}
            revealed={revealed}
            example={example}
            sound={{ canSay, say }}
            mic={mic}
            onTurn={turn}
            onTrain={train}
          />
          {/* On the trailing side of the drag: the leading one is off the screen by then. */}
          <SwipeTag
            label={t('card.learned')}
            bg={colors.accentBase}
            fg={colors.textInverted}
            style={[{ left: 14 }, rightStyle]}
          />
          <SwipeTag label={t('card.repeat')} bg={colors.neutral300} fg={colors.bg} style={[{ right: 14 }, leftStyle]} />
        </Animated.View>
      </GestureDetector>
      <CardFooter revealed={revealed} reverse={reverse} disabled={recording} onReveal={turn} onDecide={leave} />
    </View>
  );
}

function SwipeTag({ label, bg, fg, style }: { label: string; bg: string; fg: string; style: StyleProp<ViewStyle> }) {
  const { typography } = useTheme();
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { position: 'absolute', top: 14, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: bg },
        style,
      ]}
    >
      <Text style={[typography.cardTitleMedium, { color: fg }]}>{label}</Text>
    </Animated.View>
  );
}
