import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import Sound from 'react-native-sound';
import { cursorAt } from '../lib/pronunciationTrainer/waves';
import { nativeCutter, type StretchCutter } from '../services/audioSlice';
import { setPlaying } from '../services/recorder/playbackGate';

Sound.setCategory('Playback');

/* ─────────────────────────────────────────────────────────────────────────
 * One wave at a time, with a cursor that runs along it (platform plan 95, П-8 item 5; VoxOrd
 * phase 2, step 9).
 *
 * `react-native-sound` gives a position only when asked (`getCurrentTime`, through the bridge).
 * Drawing only its answers makes the cursor jump, so the cursor is an `Animated.Value` run
 * linearly on the native driver from where the sound is to where the stretch ends, at the
 * playback speed; the player is asked every `POLL_MS` and the run is restarted from the
 * answer only when the two have drifted apart by more than `DRIFT_MS` (a slow start, a stall).
 * Between polls nothing crosses the bridge and nothing re-renders.
 *
 * A stretch (`fromMs`–`toMs`) plays only part of a file: the try's word out of the whole take.
 * On Android the stretch is first cut into a file of its own (`services/audioSlice`, platform
 * plan 91, 1.8-108) and that file is played whole: stopping by position misses a short stretch
 * there. A failed cut falls back to playing by position.
 * ────────────────────────────────────────────────────────────────────── */

export const POLL_MS = 50;
export const DRIFT_MS = 60;

/** What one native `Sound` is asked to do — narrow enough for a test to stand in. */
export interface WaveSound {
  play(onEnd: (success: boolean) => void): void;
  stop(): void;
  release(): void;
  setSpeed(speed: number): void;
  setCurrentTime(seconds: number): void;
  getCurrentTime(callback: (seconds: number) => void): void;
  /** Seconds; -1 or 0 when unknown. */
  getDuration(): number;
}

export type WaveSoundFactory = (url: string, onLoad: (error: Error | null) => void) => WaveSound;

const nativeSound: WaveSoundFactory = (url, onLoad) => {
  const sound: Sound = new Sound(url, undefined, error => {
    onLoad(error ? new Error(error.message ?? 'Failed to load audio') : null);
  });
  return {
    play: onEnd => sound.play(onEnd),
    stop: () => sound.stop(),
    release: () => sound.release(),
    setSpeed: speed => sound.setSpeed(speed),
    setCurrentTime: seconds => sound.setCurrentTime(seconds),
    getCurrentTime: callback => sound.getCurrentTime(callback),
    getDuration: () => sound.getDuration(),
  };
};

export interface PlayRequest {
  /** What the cursor belongs to — the reference or the try. */
  key: string;
  url: string;
  /** The stretch of the file to play, ms; the whole file when absent. */
  fromMs?: number;
  toMs?: number;
  speed: number;
  /** The stretch played to its end (not stopped, not replaced) — the next one may follow. */
  onEnd?: () => void;
}

export interface WavePlayer {
  /** The wave sounding (or loading) now. */
  key: string | null;
  loading: boolean;
  /** ms into the stretch playing — for the cursor; 0 at rest. */
  position: Animated.Value;
  /** Resolves false when the file could not be played. */
  play(request: PlayRequest): Promise<boolean>;
  /** Changes the speed of the wave sounding now; nothing when none sounds. */
  setSpeed(speed: number): void;
  stop(): void;
}

export function useWavePlayer(
  makeSound: WaveSoundFactory = nativeSound,
  cut: StretchCutter | null = nativeCutter,
): WavePlayer {
  const [key, setKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [position] = useState(() => new Animated.Value(0));
  const sound = useRef<WaveSound | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const run = useRef<Animated.CompositeAnimation | null>(null);
  const seq = useRef(0);
  /** Set while a wave sounds: changes its speed in place. */
  const respeed = useRef<((speed: number) => void) | null>(null);

  const halt = useCallback(() => {
    seq.current += 1;
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
    run.current?.stop();
    run.current = null;
    respeed.current = null;
    if (sound.current !== null) {
      sound.current.stop();
      sound.current.release();
      sound.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    halt();
    position.setValue(0);
    setKey(null);
    setLoading(false);
  }, [halt, position]);

  useEffect(() => stop, [stop]);

  // A wave sounding (or loading) is the app making a sound: the microphone's «ear» keeps out of it.
  const source = useRef(`wave-${Math.random().toString(36).slice(2)}`);
  useEffect(() => {
    const id = source.current;
    setPlaying(id, key !== null);
    return () => setPlaying(id, false);
  }, [key]);

  /** Load and play one request; `mine` — the play it belongs to (a newer one wins). */
  const playSound = useCallback(
    (request: PlayRequest, mine: number) => {
      return new Promise<boolean>(resolve => {
        // The load callback is asynchronous on the device; a stand-in that calls it at once
        // still finds `s` assigned, because the answer is taken up in a microtask.
        const s: WaveSound = makeSound(request.url, error => {
          void Promise.resolve().then(() => loaded(error));
        });
        const loaded = (error: Error | null) => {
          if (mine !== seq.current) {
            s.release();
            resolve(false);
            return;
          }
          if (error !== null) {
            s.release();
            stop();
            resolve(false);
            return;
          }
          sound.current = s;
          const fileMs = s.getDuration() > 0 ? s.getDuration() * 1000 : Number.POSITIVE_INFINITY;
          const fromMs = Math.max(0, request.fromMs ?? 0);
          const toMs = Math.min(fileMs, request.toMs ?? fileMs);
          const lengthMs = Number.isFinite(toMs) ? Math.max(1, toMs - fromMs) : null;
          let speed = request.speed > 0 ? request.speed : 1;

          /** Run the cursor linearly from `atMs` to the end of the stretch. */
          const runFrom = (atMs: number) => {
            run.current?.stop();
            position.setValue(atMs);
            if (lengthMs === null) return;
            const left = Math.max(0, lengthMs - atMs);
            const animation = Animated.timing(position, {
              toValue: lengthMs,
              duration: left / speed,
              easing: Easing.linear,
              useNativeDriver: true,
            });
            run.current = animation;
            animation.start();
          };

          if (fromMs > 0) s.setCurrentTime(fromMs / 1000);
          setLoading(false);
          /** The stretch is over by itself: free the player, then whatever follows. */
          const ended = () => {
            if (mine !== seq.current) return;
            stop();
            request.onEnd?.();
          };
          s.play(ended);
          // Android starts a paused player on `setSpeed`: set only once it plays (useNarration).
          if (speed !== 1) s.setSpeed(speed);
          let startedAt = Date.now();
          runFrom(0);
          respeed.current = next => {
            if (next <= 0 || next === speed) return;
            const at = cursorAt(0, startedAt, Date.now(), speed, lengthMs ?? Number.POSITIVE_INFINITY);
            speed = next;
            s.setSpeed(next);
            startedAt = Date.now() - at / next;
            runFrom(at);
          };
          resolve(true);

          timer.current = setInterval(() => {
            s.getCurrentTime(seconds => {
              if (mine !== seq.current) return;
              const at = seconds * 1000 - fromMs;
              if (lengthMs !== null && at >= lengthMs) {
                ended();
                return;
              }
              const expected = cursorAt(0, startedAt, Date.now(), speed, lengthMs ?? Number.POSITIVE_INFINITY);
              if (Math.abs(at - expected) > DRIFT_MS) {
                startedAt = Date.now() - Math.max(0, at) / speed;
                runFrom(Math.max(0, at));
              }
            });
          }, POLL_MS);
        };
      });
    },
    [makeSound, position, stop],
  );

  const play = useCallback(
    (asked: PlayRequest) => {
      halt();
      const mine = seq.current;
      setKey(asked.key);
      setLoading(true);
      position.setValue(0);
      const stretch = cut !== null && asked.toMs !== undefined && Number.isFinite(asked.toMs);
      if (!stretch) return playSound(asked, mine);
      return cut(asked.url, Math.max(0, asked.fromMs ?? 0), asked.toMs!).then(path => {
        if (mine !== seq.current) return false;
        return playSound(
          path === null ? asked : { ...asked, url: path, fromMs: undefined, toMs: undefined },
          mine,
        );
      });
    },
    [cut, halt, playSound, position],
  );

  const setSpeed = useCallback((speed: number) => respeed.current?.(speed), []);

  return { key, loading, position, play, setSpeed, stop };
}
