import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoomEar } from '../../hooks/useRoomEar';
import {
  AUTO_STOP_POLL_MS,
  createAutoStop,
  FRAME_TIMING,
  type AutoStop,
} from '../../lib/pronunciationTrainer/autoStop';
import {
  createNativeRecorder,
  flatLevels,
  type Capture,
  type RecorderPort,
} from '../../services/recorder';

/* ─────────────────────────────────────────────────────────────────────────
 * The microphone of a pronunciation session (platform plan 86, VoxOrd step 15.3; plan 91, П-24).
 *
 * One port per take, opened on «Record». While it records, the meter's bars and whether voice has
 * been heard are read at the native meter's pace, and the reading trainer's automatic stop
 * (`createAutoStop`, with the frame's longer waits) ends the take by itself: voice, then quiet →
 * the take is handed over; no voice at all → it is thrown away unsent and the take limit is not
 * touched. The button still stops it by hand.
 *
 * The take's file outlives the hand-over: the verdict plays it beside the word alone. It is
 * deleted (`close`) when the next take begins and when the screen goes — never before the upload
 * has read it (1.8-98).
 * ────────────────────────────────────────────────────────────────────── */

export type MicTrouble = 'denied' | 'missing';

export interface TakeRecorder {
  recording: boolean;
  /** Voice has been heard in the take recording now. */
  heard: boolean;
  /** The meter's bars, oldest first. */
  levels: number[];
  mic: MicTrouble | null;
  /** The last take had no voice in it and was thrown away. */
  silent: boolean;
  begin(): Promise<void>;
  end(): Promise<void>;
}

export interface UseTakeRecorderOptions {
  /** Hands the take over; the file lives at least until the returned promise settles. */
  onCapture: (capture: Capture) => void | Promise<void>;
  /** For tests: a microphone that is not the phone's. */
  createPort?: () => RecorderPort;
  /** For tests: the port the room's «ear» listens through (its own — a take's port has its own life). */
  createEarPort?: () => RecorderPort;
  /** For tests: whether the room's «ear» may listen unasked. */
  canListen?: () => Promise<boolean>;
  /** For tests: the clock of the automatic stop. */
  now?: () => number;
}

/** Closing deletes every take file of the port: the last take's too. */
function release(port: { current: RecorderPort | null }): void {
  port.current?.cancel();
  port.current?.close();
  port.current = null;
}

export function useTakeRecorder({
  onCapture,
  createPort = createNativeRecorder,
  createEarPort = createNativeRecorder,
  canListen,
  now = Date.now,
}: UseTakeRecorderOptions): TakeRecorder {
  const [recording, setRecording] = useState(false);
  const [heard, setHeard] = useState(false);
  const [levels, setLevels] = useState<number[]>(flatLevels);
  const [mic, setMic] = useState<MicTrouble | null>(null);
  const [silent, setSilent] = useState(false);
  const port = useRef<RecorderPort | null>(null);
  const busy = useRef(false);
  const live = useRef(true);
  const hand = useRef(onCapture);
  hand.current = onCapture;
  const clock = useRef(now);
  clock.current = now;
  // The room between takes: the next take is judged against it (plan 91, phase 9, M2).
  const ear = useRoomEar({ listening: !recording, createPort: createEarPort, canListen, now });

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      release(port);
    };
  }, []);

  const begin = useCallback(async () => {
    if (busy.current || recording) return;
    busy.current = true;
    setMic(null);
    setSilent(false);
    try {
      release(port);
      const next = createPort();
      const opened = await next.open();
      if (opened !== 'ok') {
        next.close();
        setMic(opened === 'denied' ? 'denied' : 'missing');
        return;
      }
      if ((await next.start()) !== 'ok') {
        next.close();
        setMic('missing');
        return;
      }
      port.current = next;
      setHeard(false);
      setLevels(flatLevels());
      setRecording(true);
    } finally {
      busy.current = false;
    }
  }, [createPort, recording]);

  const end = useCallback(async () => {
    const active = port.current;
    if (active === null || busy.current) return;
    busy.current = true;
    try {
      const capture = await active.stop();
      if (live.current) {
        setRecording(false);
        setLevels(flatLevels());
      }
      if (capture !== null) await hand.current(capture);
    } finally {
      busy.current = false;
    }
  }, []);

  /** No voice: nothing is sent, the file goes at once. */
  const giveUp = useCallback(() => {
    if (busy.current) return;
    release(port);
    setRecording(false);
    setLevels(flatLevels());
    setSilent(true);
  }, []);

  const auto = useRef<{ end: () => void; giveUp: () => void }>({ end: () => undefined, giveUp });
  auto.current = { end: () => void end(), giveUp };

  useEffect(() => {
    if (!recording) return;
    const began = clock.current();
    const judge: AutoStop = createAutoStop(FRAME_TIMING, ear.heard(began));
    const timer = setInterval(() => {
      const active = port.current;
      if (active === null) return;
      setLevels(active.levels());
      const verdict = judge.feed(active.loudness(), clock.current() - began);
      setHeard(judge.heard());
      if (verdict === 'go') return;
      clearInterval(timer);
      if (verdict === 'stop') auto.current.end();
      else auto.current.giveUp();
    }, AUTO_STOP_POLL_MS);
    return () => clearInterval(timer);
  }, [recording, ear]);

  return { recording, heard, levels, mic, silent, begin, end };
}
