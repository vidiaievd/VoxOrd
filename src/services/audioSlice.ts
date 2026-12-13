import { NativeModules, Platform } from 'react-native';

/* ─────────────────────────────────────────────────────────────────────────
 * A stretch of a sound cut into a file of its own (platform plan 91, 1.8-108) — the native
 * `AudioSlice` module (`android/.../audio/AudioSliceModule.kt`).
 *
 * Android cannot stop a short stretch by position: a short file goes to the audio buffer at once
 * and the player reports position 0 for the first ~600 ms, so «play this sound of the word»
 * played the whole word. The stretch is cut into a WAV and that file is played whole.
 * ────────────────────────────────────────────────────────────────────── */

/** The path of a WAV holding `[fromMs, toMs)` of `url`, or null when it could not be cut. */
export type StretchCutter = (url: string, fromMs: number, toMs: number) => Promise<string | null>;

interface AudioSliceNative {
  slice(source: string, fromMs: number, toMs: number): Promise<string>;
}

const native = NativeModules.AudioSlice as AudioSliceNative | undefined;

/** Android's cutter; null elsewhere (and in tests), where stretches play by position. */
export const nativeCutter: StretchCutter | null =
  Platform.OS === 'android' && native !== undefined
    ? (url, fromMs, toMs) =>
        native.slice(url, fromMs, toMs).then(
          path => path,
          () => null,
        )
    : null;
