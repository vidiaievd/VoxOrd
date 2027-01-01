import { useCallback, useEffect, useRef } from 'react';
import { spokenText } from '../lib/spokenText';
import { speechLocale } from '../lib/speechLocale';
import { prefetchWordSounds, wordPlayer } from '../services/wordPlayer';
import type { WordSoundSource } from '../services/wordAudio';
import { useSettings } from './useSettings';

/** How long after the card turns the word is said (platform plan 106, Р1). */
export const AUTOPLAY_DELAY_MS = 450;

/** How many words ahead of the card on screen are fetched. */
export const PREFETCH_AHEAD = 5;

/** Whether there is anything to say: words to read, and a voice or a recording for them. */
export function hasWordSound(source: WordSoundSource): boolean {
  if (spokenText(source.text) === '') return false;
  return !!source.audioMediaId || speechLocale(source.language) !== null;
}

/**
 * The speaker of a flash card: `say` for the button, and — once, `AUTOPLAY_DELAY_MS` after
 * `revealed` first turns true — by itself, unless «Play words aloud» is off. `cancel` is the
 * swipe: nothing scheduled or still loading is heard after it.
 */
export function useCardSound(
  source: WordSoundSource & { key: string | number },
  revealed: boolean,
) {
  const { autoplayAudio } = useSettings();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The word the autoplay has been spent on: turning the card again does not repeat it. */
  const spent = useRef<string | number | null>(null);
  const latest = useRef(source);
  latest.current = source;

  const clear = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const say = useCallback(() => {
    clear();
    void wordPlayer.say(latest.current);
  }, [clear]);

  const cancel = useCallback(() => {
    clear();
    wordPlayer.stop();
  }, [clear]);

  // Another word, or the card gone: what was meant for this one is dropped.
  useEffect(() => cancel, [source.key, cancel]);

  useEffect(() => {
    if (!revealed || spent.current === source.key) return;
    spent.current = source.key;
    if (autoplayAudio && hasWordSound(latest.current)) {
      timer.current = setTimeout(say, AUTOPLAY_DELAY_MS);
    }
  }, [revealed, source.key, autoplayAudio, say]);

  return { canSay: hasWordSound(source), say, cancel };
}

/** Fetches the sounds of the cards coming up. */
export function usePrefetchWordSounds(sources: readonly WordSoundSource[]): void {
  const next = sources.slice(0, PREFETCH_AHEAD);
  const key = next.map(s => `${s.audioMediaId ?? ''}:${s.text}`).join('|');
  const latest = useRef(next);
  latest.current = next;
  useEffect(() => {
    if (latest.current.length > 0) void prefetchWordSounds(latest.current);
  }, [key]);
}
