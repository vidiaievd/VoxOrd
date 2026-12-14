import { useEffect, useRef } from 'react';
import {
  AUTO_STOP_POLL_MS,
  createBackgroundEar,
} from '../lib/pronunciationTrainer/autoStop';
import {
  canListenUnasked,
  createNativeRecorder,
  roomIsQuiet,
  type RecorderPort,
} from '../services/recorder';

/* ─────────────────────────────────────────────────────────────────────────
 * The microphone's «ear» between takes — plan 91-pronunciation, phase 9, M2.
 *
 * The automatic stop judges voice against the room the take is in, and a room is not one level: a
 * TV or a song is its loud moments. The warm-up at the start of a take is too short to hear them, so
 * while the learner reads a verdict or listens to a model, the microphone listens to the room and
 * the next take starts from what it heard (`createBackgroundEar`, `createAutoStop`'s second
 * argument). The web keeps its stream open and does the same; Android has no stream to keep, so the
 * ear is the module's level check (`meter`: a recorder into a throwaway file).
 *
 * It listens only when the microphone may be opened unasked (`canListen`) — a first-time learner
 * gets the dialog on «Record», not before it — and never while the app itself plays a sound
 * (`playbackGate`): Android's `MIC` source has no echo cancellation and the speaker is next to it.
 * The ear has its own port, so the take's port keeps its own life (a take file outlives the
 * hand-over, 1.8-98); when a take begins the native module gives the microphone to the take.
 * ────────────────────────────────────────────────────────────────────── */

export interface RoomEar {
  /** What the room sounded like in the last seconds, dBFS; empty when not enough was heard. */
  heard(atMs?: number): number[];
}

export function useRoomEar({
  listening,
  createPort = createNativeRecorder,
  canListen = canListenUnasked,
  now = Date.now,
}: {
  /** True while no take records and none is being sent. */
  listening: boolean;
  createPort?: () => RecorderPort;
  /** Whether the microphone may be opened unasked. */
  canListen?: () => Promise<boolean>;
  now?: () => number;
}): RoomEar {
  const ear = useRef(createBackgroundEar());
  const port = useRef<RecorderPort | null>(null);
  const clock = useRef(now);
  clock.current = now;
  const make = useRef(createPort);
  make.current = createPort;
  const permitted = useRef(canListen);
  permitted.current = canListen;

  useEffect(
    () => () => {
      port.current?.close();
      port.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!listening) return;
    let alive = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    void (async () => {
      if (port.current === null) {
        if (!(await permitted.current()) || !alive) return;
        const next = make.current();
        if ((await next.open()) !== 'ok' || !alive) {
          next.close();
          return;
        }
        port.current = next;
      }
      const active = port.current;
      if (!alive || active === null) return;
      active.meter(true);
      timer = setInterval(() => {
        const at = clock.current();
        if (roomIsQuiet(at)) ear.current.hear(active.loudness(), at);
      }, AUTO_STOP_POLL_MS);
    })();
    return () => {
      alive = false;
      if (timer !== null) clearInterval(timer);
      port.current?.meter(false);
    };
  }, [listening]);

  // One object for the life of the screen: effects depend on it.
  const api = useRef<RoomEar>({ heard: (atMs = clock.current()) => ear.current.heard(atMs) });
  return api.current;
}
