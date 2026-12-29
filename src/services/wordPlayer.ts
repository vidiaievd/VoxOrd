import Tts from 'react-native-tts';
import { createClipPlayer, type ClipPlayer } from '../hooks/useClipPlayer';
import { spokenText } from '../lib/spokenText';
import { speechLocale } from '../lib/speechLocale';
import { connectivity } from './connectivity';
import { wordAudio, type WordSoundSource } from './wordAudio';

/**
 * The one voice of words (platform plan 106, К1): a new word silences the one before, and a
 * `stop()` also drops a sound still being fetched — a card swiped away never speaks over the next.
 */

/** How long a tap waits for a file not yet on the phone before the phone's own voice answers. */
export const FETCH_WAIT_MS = 2500;

export interface PhoneVoice {
  speak(text: string, locale: string): void;
  stop(): void;
}

export interface WordPlayerDeps {
  resolve(source: WordSoundSource, network: boolean): Promise<string | null>;
  clips: ClipPlayer;
  phone: PhoneVoice;
  isOffline(): boolean;
}

export class WordPlayer {
  /** Bumped by every `say` and `stop`: what an older call fetched is not played. */
  private run = 0;

  constructor(private readonly deps: WordPlayerDeps) {}

  async say(source: WordSoundSource): Promise<void> {
    this.stop();
    const mine = this.run;
    const url = await this.fetch(source);
    if (mine !== this.run) return;
    if (url && (await this.deps.clips.play({ id: url, url })) === 'played') return;
    if (mine !== this.run) return;

    const locale = speechLocale(source.language);
    const text = spokenText(source.text);
    if (locale && text) this.deps.phone.speak(text, locale);
  }

  stop(): void {
    this.run++;
    this.deps.clips.stop();
    this.deps.phone.stop();
  }

  private fetch(source: WordSoundSource): Promise<string | null> {
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(null), FETCH_WAIT_MS);
      this.deps
        .resolve(source, !this.deps.isOffline())
        .catch(() => null)
        .then(url => {
          clearTimeout(timer);
          resolve(url);
        });
    });
  }
}

/** What of the phone's speech engine is used. */
export interface SpeechEngine {
  setDefaultLanguage(locale: string): Promise<unknown>;
  speak(text: string): unknown;
  stop(): unknown;
}

/**
 * The phone's own voice. The engine takes a moment to change its language, and a `stop` in that
 * moment has to hold: the word would otherwise be said over the next card, or into the learner's
 * own recording (platform plan 106, К4).
 */
export function createPhoneVoice(engine: SpeechEngine): PhoneVoice {
  let turn = 0;
  return {
    speak(text, locale) {
      const mine = ++turn;
      engine
        .setDefaultLanguage(locale)
        .catch(() => undefined)
        .finally(() => {
          if (mine !== turn) return;
          engine.stop();
          engine.speak(text);
        });
    },
    stop() {
      turn++;
      engine.stop();
    },
  };
}

export const wordPlayer = new WordPlayer({
  resolve: (source, network) => wordAudio.resolve(source, network),
  clips: createClipPlayer(),
  phone: createPhoneVoice(Tts),
  isOffline: () => connectivity.getState() === 'offline',
});

/**
 * Fetches the recordings ahead, one at a time, so the next cards speak at once; a word without
 * one has nothing to fetch. `pace` is awaited before each — the course walk keeps to the
 * gateway's limit with it.
 */
export async function prefetchWordSounds(
  sources: readonly WordSoundSource[],
  pace?: () => Promise<void>,
): Promise<void> {
  for (const source of sources) {
    if (!source.audioMediaId) continue;
    if (connectivity.getState() === 'offline') return;
    await pace?.();
    await wordAudio.resolve(source).catch(() => null);
  }
}
