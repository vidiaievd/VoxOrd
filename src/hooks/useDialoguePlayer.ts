import { useCallback, useEffect, useRef, useState } from 'react';
import { getMediaAsset } from '../api/media';
import type { LessonParagraph } from '../api/types';
import { mediaCache } from '../services/mediaCache';
import { findNarrationId, type NarrationController } from './useNarration';
import { useWavePlayer } from './useWavePlayer';

/** Played after the line's last sound, so its end is not clipped; never into the next line. */
const TAIL_MS = 120;

export interface DialoguePlayer {
  /** The lesson's player over the dialogue; using it stops a line playing alone. */
  bar: NarrationController;
  /** The line sounding now, alone or within the whole recording. */
  current: number | null;
  /** The line asked for and not sounding yet. */
  loading: number | null;
  /** The line that could not be played. */
  failed: number | null;
  /** Play this line alone, or stop it when it is the one sounding. */
  toggleLine: (index: number) => void;
}

export const isTimed = (
  p: LessonParagraph,
): p is LessonParagraph & { startMs: number; endMs: number } =>
  typeof p.startMs === 'number' && typeof p.endMs === 'number' && p.endMs > p.startMs;

/** The timed line at `ms` of the recording: the last one begun, pauses after it included. */
export function lineAt(paragraphs: readonly LessonParagraph[], ms: number): number | null {
  let found: number | null = null;
  paragraphs.forEach((p, i) => {
    if (isTimed(p) && p.startMs <= ms) found = i;
  });
  return found;
}

/**
 * Listening to a dialogue line by line (platform plan 107): one line sounds at a time, at the
 * speed of the lesson's player, which then stands at the end of that line.
 *
 * The line is played by `useWavePlayer`, which cuts it out of the recording on Android — the
 * pauses between lines are under half a second, and stopping by position runs over them. The cut
 * needs the file at hand, so the recording is kept on the phone at the first line asked for.
 */
export function useDialoguePlayer({
  paragraphs,
  mediaIds,
  narration,
}: {
  paragraphs: readonly LessonParagraph[];
  mediaIds: readonly string[];
  narration: NarrationController;
}): DialoguePlayer {
  const wave = useWavePlayer();
  const [line, setLine] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  const seq = useRef(0);
  const { speed, seekTo, pause } = narration;
  const { play, stop, setSpeed } = wave;
  const speedRef = useRef(speed);

  useEffect(() => {
    speedRef.current = speed;
    setSpeed(speed);
  }, [speed, setSpeed]);

  const stopLine = useCallback(() => {
    seq.current += 1;
    stop();
    setLine(null);
  }, [stop]);

  // Another recording, or the screen closed: an answer still on its way starts nothing.
  const mediaKey = mediaIds.join(',');
  useEffect(() => {
    setFailed(null);
    return stopLine;
  }, [mediaKey, stopLine]);

  const playLine = useCallback(
    async (index: number) => {
      const paragraph = paragraphs[index];
      if (!paragraph || !isTimed(paragraph)) return;
      stopLine();
      const mine = seq.current;
      pause();
      seekTo(paragraph.startMs / 1000);
      setFailed(null);
      setLine(index);

      const next = paragraphs.slice(index + 1).find(isTimed);
      const toMs = Math.max(
        paragraph.endMs,
        Math.min(paragraph.endMs + TAIL_MS, next?.startMs ?? Number.POSITIVE_INFINITY),
      );
      let played = false;
      try {
        const url = await recordingUrl(mediaKey === '' ? [] : mediaKey.split(','));
        if (mine !== seq.current) return;
        played = await play({
          key: `line-${index}`,
          url,
          fromMs: paragraph.startMs,
          toMs,
          speed: speedRef.current,
          onEnd: () => {
            if (mine !== seq.current) return;
            setLine(null);
            seekTo(paragraph.endMs / 1000);
          },
        });
      } catch {
        // Told under the line, below.
      }
      if (played || mine !== seq.current) return;
      setLine(null);
      setFailed(index);
    },
    [paragraphs, mediaKey, pause, play, seekTo, stopLine],
  );

  const whole =
    line === null && narration.status === 'playing'
      ? lineAt(paragraphs, narration.position * 1000)
      : null;
  const current = line ?? whole;

  const toggleLine = useCallback(
    (index: number) => {
      if (index !== current) playLine(index).catch(() => undefined);
      else if (line !== null) stopLine();
      else pause();
    },
    [current, line, pause, playLine, stopLine],
  );

  const bar: NarrationController = {
    ...narration,
    toggle: () => {
      stopLine();
      narration.toggle();
    },
    seekBy: seconds => {
      stopLine();
      narration.seekBy(seconds);
    },
  };

  const sounding = wave.key !== null && !wave.loading;
  return { bar, current, loading: line !== null && !sounding ? line : null, failed, toggleLine };
}

/** Where the recording can be read from: the phone's copy, made now if there was none. */
async function recordingUrl(mediaIds: readonly string[]): Promise<string> {
  const id = await findNarrationId(mediaIds);
  if (id === null) throw new Error('The dialogue has no recording');
  // Not kept (no room, a storage fault): the server's link plays as well, only slower.
  await mediaCache.download(id).catch(() => false);
  return (await getMediaAsset(id)).url;
}
