import type { ComponentType } from 'react';
import type { Word } from '../../../db/words';
import type { CardExample } from '../../../hooks/useCard';
import type { CardMic } from '../../../hooks/useCardMic';

/**
 * What a card looks like, and nothing else: `CardStage` owns the swipe, the sound, the microphone
 * and whether the answer is open; a face draws them. A face imports from `parts`, never from
 * another face.
 */
export interface CardFaceProps {
  word: Word;
  /** The meaning is asked from, the word is the answer (platform plan 106, К2). */
  reverse: boolean;
  /** Until then a reverse card must not give the word away: not in text, not in sound. */
  revealed: boolean;
  example: CardExample | null;
  sound: { canSay: boolean; say: () => void };
  mic: CardMic;
  /** Opens the answer, or closes it again. */
  onTurn: () => void;
  /** The trainer on the words just scored; absent — «Practise» is not offered. */
  onTrain?: () => void;
}

export type CardFace = ComponentType<CardFaceProps>;
