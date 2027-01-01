import { useCallback, useEffect, useRef, useState } from 'react';
import Sound from 'react-native-sound';
import { getMediaAsset } from '../api/media';

export type NarrationStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

/** The speeds a learner cycles through — slower for a text read at the edge of their level, faster for one they know. */
export const NARRATION_SPEEDS = [1, 1.25, 0.75] as const;

/** How often the position is read while playing — `react-native-sound` has no time events. */
const POLL_MS = 500;

export interface NarrationController {
  status: NarrationStatus;
  /** Seconds into the clip. */
  position: number;
  /** Seconds in the clip, once it has loaded; 0 before. */
  duration: number;
  speed: number;
  toggle: () => void;
  /** Jump by `seconds`, back or forward, inside the clip. */
  seekBy: (seconds: number) => void;
  /** Stand at `seconds`; before the clip is loaded, where playing will start. */
  seekTo: (seconds: number) => void;
  /** Stop where it is; a clip still loading will wait to be played. */
  pause: () => void;
  cycleSpeed: () => void;
}

/**
 * A lesson's narration: play and pause, a jump back or forward, a slower speed.
 *
 * Its own hook rather than `useAudioPlayer`, which plays a clip through and has no position,
 * and rather than `useExerciseAudio`, which is the exercise's listening model — allowances,
 * a gate, segments — and nothing a text read for pleasure needs.
 *
 * The asset URL is signed for an hour (src/api/media.ts), so it is fetched when playback
 * starts, never kept with the lesson.
 *
 * `pollMs` — how often the position is read; a dialogue, which shows the line sounding, asks
 * for it more often than a text does.
 */
export function useNarration(mediaId: string | null, pollMs: number = POLL_MS): NarrationController {
  const [status, setStatus] = useState<NarrationStatus>('idle');
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<number>(NARRATION_SPEEDS[0]);
  const soundRef = useRef<Sound | null>(null);
  const mounted = useRef(true);
  /**
   * The speed to play at, read when playback starts. Applied to a playing clip only: on
   * Android `setSpeed` on a paused player starts it playing.
   */
  const speedRef = useRef<number>(NARRATION_SPEEDS[0]);
  const playingRef = useRef(false);
  /** Where a clip not loaded yet is to start, seconds. */
  const startAt = useRef(0);
  /** False once a clip was paused while loading: it then loads and stands. */
  const wanted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      soundRef.current?.release();
      soundRef.current = null;
    };
  }, [mediaId]);

  const play = useCallback((sound: Sound) => {
    setStatus('playing');
    playingRef.current = true;
    sound.play(success => {
      playingRef.current = false;
      if (!mounted.current) return;
      if (!success) {
        setStatus('error');
        return;
      }
      // Played to the end: back to the start, ready to be heard again.
      sound.setCurrentTime(0);
      setPosition(0);
      setStatus('idle');
    });
    sound.setSpeed(speedRef.current);
  }, []);

  const toggle = useCallback(() => {
    if (!mediaId) return;
    wanted.current = true;
    if (status === 'loading') return;
    const sound = soundRef.current;
    if (sound) {
      if (status === 'playing') {
        sound.pause();
        playingRef.current = false;
        setStatus('paused');
      } else {
        play(sound);
      }
      return;
    }

    setStatus('loading');
    (async () => {
      try {
        const asset = await getMediaAsset(mediaId);
        if (!mounted.current) return;
        const loaded = new Sound(asset.url, undefined, loadError => {
          if (!mounted.current) return;
          if (loadError) {
            setStatus('error');
            return;
          }
          soundRef.current = loaded;
          setDuration(loaded.getDuration());
          if (startAt.current > 0) loaded.setCurrentTime(startAt.current);
          if (wanted.current) play(loaded);
          else setStatus('paused');
        });
      } catch {
        if (mounted.current) setStatus('error');
      }
    })();
  }, [mediaId, play, status]);

  useEffect(() => {
    if (status !== 'playing') return;
    const timer = setInterval(() => {
      soundRef.current?.getCurrentTime(seconds => {
        if (mounted.current) setPosition(seconds);
      });
    }, pollMs);
    return () => clearInterval(timer);
  }, [status, pollMs]);

  const seekBy = useCallback(
    (seconds: number) => {
      const sound = soundRef.current;
      if (!sound) return;
      sound.getCurrentTime(current => {
        const to = Math.min(Math.max(0, current + seconds), duration || current + seconds);
        sound.setCurrentTime(to);
        if (mounted.current) setPosition(to);
      });
    },
    [duration],
  );

  const seekTo = useCallback((seconds: number) => {
    startAt.current = seconds;
    soundRef.current?.setCurrentTime(seconds);
    setPosition(seconds);
  }, []);

  const pause = useCallback(() => {
    wanted.current = false;
    if (!playingRef.current) return;
    soundRef.current?.pause();
    playingRef.current = false;
    setStatus('paused');
  }, []);

  const cycleSpeed = useCallback(() => {
    const at = NARRATION_SPEEDS.indexOf(speedRef.current as (typeof NARRATION_SPEEDS)[number]);
    const next = NARRATION_SPEEDS[(at + 1) % NARRATION_SPEEDS.length] ?? 1;
    speedRef.current = next;
    setSpeed(next);
    if (playingRef.current) soundRef.current?.setSpeed(next);
  }, []);

  return { status, position, duration, speed, toggle, seekBy, seekTo, pause, cycleSpeed };
}

/**
 * Which of a lesson's media is its narration: the first audio among them.
 *
 * The reader's `mediaIds` carry no type, and a text can hold pictures beside its recording,
 * so each is asked for until one turns out to be audio. `null` when there is none; the hook
 * also answers it while asking and when the asking fails — offline, the reader is the text alone.
 */
export async function findNarrationId(mediaIds: readonly string[]): Promise<string | null> {
  for (const id of mediaIds) {
    if ((await getMediaAsset(id)).mimeType.startsWith('audio/')) return id;
  }
  return null;
}

/** `findNarrationId` for a screen. */
export function useNarrationId(mediaIds: readonly string[]): string | null {
  const [found, setFound] = useState<string | null>(null);
  const key = mediaIds.join(',');

  useEffect(() => {
    let cancelled = false;
    setFound(null);
    findNarrationId(key === '' ? [] : key.split(',')).then(
      id => {
        if (!cancelled) setFound(id);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  return found;
}
