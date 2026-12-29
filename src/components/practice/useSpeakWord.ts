import { useCallback, useEffect } from 'react';
import { hasWordSound } from '../../hooks/useWordSound';
import { wordPlayer } from '../../services/wordPlayer';

/**
 * Says a word in the deck's language — the speaker next to the word in the quiz phase. A word
 * with neither a recording nor a voice for its language gets no button, rather than Norwegian
 * read with an English voice.
 */
export function useSpeakWord(languageCode: string | null | undefined) {
  useEffect(() => () => wordPlayer.stop(), []);

  const speak = useCallback(
    (text: string, audioMediaId?: string | null) => {
      void wordPlayer.say({ text, language: languageCode, audioMediaId });
    },
    [languageCode],
  );

  return { speak, canSpeak: hasWordSound({ text: 'a', language: languageCode }) };
}
