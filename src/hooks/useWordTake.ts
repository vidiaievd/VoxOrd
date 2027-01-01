import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteMediaAsset, fetchMediaAsset, uploadRecording, type RecordingOwner } from '../api/media';
import { AUTO_STOP_POLL_MS, createAutoStop, WORD_TIMING } from '../lib/pronunciationTrainer/autoStop';
import type { Capture, InterruptReason, MicFailure, RecorderPort } from '../services/recorder';
import { useRoomEar } from './useRoomEar';

/* ─────────────────────────────────────────────────────────────────────────
 * One word said and heard: record → stop by itself → upload → wait for the server's copy → check
 * → delete (platform plan 95, steps 7–13a; taken out of `PronunciationTrainer` by plan 106, К4, so
 * the flash card has the same microphone).
 *
 * The hook knows nothing of what a take is checked against: a `TakeJob` names the asset's owner
 * and asks the server, and every way a take can end comes back as one `TakeOutcome`. A job without
 * a check is a take only to listen back to (К6): nothing of it leaves the phone. A take is
 * never a hand-in: its asset is deleted whatever came of it. The file on the phone lives until the
 * screen goes, so the trainer can play it back.
 *
 * Leaving the screen drops the take wherever it is: recording stops, an upload under way ends in a
 * deleted asset, and a check not asked yet is not asked — nobody pays for an answer nobody will see.
 * ────────────────────────────────────────────────────────────────────── */

/** media-service makes the speech variant after finalize; the model hears nothing before it. */
const READY_WAIT_MS = 21_000;
/** A word is converted in some 0.25 s: asked often at first, then at an easy pace. */
const READY_POLL_FAST_MS = 250;
const READY_POLL_SLOW_MS = 700;
const READY_FAST_FOR_MS = 2_000;
const SETTLED = new Set(['READY', 'FAILED', 'DELETED']);

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export type TakePhase = 'idle' | 'rec' | 'sending' | 'checking';

/** The take on this phone. */
export interface Take {
  path: string;
  /** The whole recording, ms. */
  totalMs: number;
  /** Loudness over the whole recording: the server's peaks, else the recorder's envelope. */
  peaks: number[];
}

export type TakeOutcome<R> =
  | { kind: 'mic'; reason: MicFailure }
  /** No voice in it: thrown away unsent. */
  | { kind: 'silent' }
  /** The phone took the microphone, or the app went to the background: not the learner's try. */
  | { kind: 'interrupted'; reason: InterruptReason }
  /** Not recorded, or not uploaded: there is nothing to check. */
  | { kind: 'lost' }
  /** Recorded for the learner's own ear: the job asked for no check. */
  | { kind: 'recorded'; take: Take }
  | { kind: 'checked'; take: Take; result: R }
  | { kind: 'checkFailed'; take: Take; error: unknown };

export type TakeJob<R> = {
  /** Told once, and not at all once the screen has gone. */
  onOutcome: (outcome: TakeOutcome<R>) => void;
} & (
  | {
      /** What the recording belongs to: the attempt, or the dictionary word. */
      owner: RecordingOwner;
      filename: (mimeType: string) => string;
      check: (assetId: string) => Promise<R>;
    }
  | { owner?: undefined; filename?: undefined; check?: undefined }
);

export interface WordTake<R> {
  phase: TakePhase;
  begin: (job: TakeJob<R>) => Promise<void>;
  /** The learner's own «stop»; the automatic one does the same. */
  finish: () => Promise<void>;
}

export interface UseWordTakeOptions {
  /** A fresh microphone, opened on the first `begin`. */
  createPort: () => RecorderPort;
  /**
   * Whether the microphone may listen to the room between takes, for a surer automatic stop
   * (`useRoomEar`). A screen about pronunciation does; one that only offers a microphone does not.
   */
  listenToRoom: boolean;
  /** For tests: the port the room's «ear» listens through. */
  createEarPort?: () => RecorderPort;
  canListen?: () => Promise<boolean>;
}

async function untilProcessed(
  assetId: string,
  gone: () => boolean,
): Promise<{ peaks: number[] | null; durationMs: number | null }> {
  const began = Date.now();
  while (!gone() && Date.now() - began < READY_WAIT_MS) {
    try {
      const asset = await fetchMediaAsset(assetId);
      if (asset.status === undefined || SETTLED.has(asset.status)) {
        return { peaks: asset.peaks ?? null, durationMs: asset.durationMs ?? null };
      }
    } catch {
      break;
    }
    await sleep(Date.now() - began < READY_FAST_FOR_MS ? READY_POLL_FAST_MS : READY_POLL_SLOW_MS);
  }
  return { peaks: null, durationMs: null };
}

export function useWordTake<R>({
  createPort,
  listenToRoom,
  createEarPort,
  canListen,
}: UseWordTakeOptions): WordTake<R> {
  const [phase, setPhase] = useState<TakePhase>('idle');
  const port = useRef<RecorderPort | null>(null);
  const offInterrupt = useRef<(() => void) | null>(null);
  const job = useRef<TakeJob<R> | null>(null);
  /** Bumped by every new take, every settled one and the screen's end: an older take reports to nobody. */
  const run = useRef(0);
  /** What the take is doing, for callbacks that outlive a render. */
  const stage = useRef<'idle' | 'opening' | 'rec' | 'busy'>('idle');
  const make = useRef(createPort);
  make.current = createPort;
  // The room between tries: the next try is judged against it (plan 91, phase 9, M2).
  const ear = useRoomEar({ listening: listenToRoom && phase === 'idle', createPort: createEarPort, canListen });

  const settle = useCallback((mine: number, outcome: TakeOutcome<R>) => {
    if (mine !== run.current) return;
    const told = job.current;
    run.current += 1;
    job.current = null;
    stage.current = 'idle';
    setPhase('idle');
    told?.onOutcome(outcome);
  }, []);

  useEffect(
    () => () => {
      run.current += 1;
      stage.current = 'idle';
      offInterrupt.current?.();
      offInterrupt.current = null;
      port.current?.cancel();
      // Closing the port deletes every take file of this visit.
      port.current?.close();
      port.current = null;
    },
    [],
  );

  const begin = useCallback(
    async (next: TakeJob<R>) => {
      if (stage.current !== 'idle') return;
      stage.current = 'opening';
      const mine = ++run.current;
      job.current = next;
      if (port.current === null) {
        const fresh = make.current();
        const opened = await fresh.open();
        if (opened !== 'ok' || mine !== run.current) {
          fresh.close();
          if (opened !== 'ok') settle(mine, { kind: 'mic', reason: opened });
          return;
        }
        port.current = fresh;
        offInterrupt.current = fresh.onInterrupt(reason => {
          if (stage.current !== 'rec') return;
          port.current?.cancel();
          settle(run.current, { kind: 'interrupted', reason });
        });
      }
      const active = port.current;
      const started = await active.start();
      if (mine !== run.current) return;
      if (started !== 'ok') {
        settle(mine, { kind: 'mic', reason: 'noDevice' });
        return;
      }
      stage.current = 'rec';
      setPhase('rec');
    },
    [settle],
  );

  const finish = useCallback(async () => {
    const active = port.current;
    const current = job.current;
    // The automatic stop and the button must not both send it.
    if (active === null || current === null || stage.current !== 'rec') return;
    stage.current = 'busy';
    const mine = run.current;
    const gone = () => mine !== run.current;
    setPhase('sending');
    let assetId: string | null = null;
    try {
      const capture: Capture | null = await active.stop();
      if (gone()) return;
      if (capture === null) {
        settle(mine, { kind: 'lost' });
        return;
      }
      const take: Take = { path: capture.path, totalMs: capture.seconds * 1000, peaks: capture.envelope };
      if (current.check === undefined) {
        settle(mine, { kind: 'recorded', take });
        return;
      }
      try {
        ({ assetId } = await uploadRecording({
          path: capture.path,
          mimeType: capture.mimeType,
          size: capture.size,
          ...current.owner,
          filename: current.filename(capture.mimeType),
        }));
      } catch {
        settle(mine, { kind: 'lost' });
        return;
      }
      if (gone()) return;
      setPhase('checking');
      const processed = await untilProcessed(assetId, gone);
      if (gone()) return;
      if (processed.peaks !== null && processed.peaks.length > 0 && processed.durationMs) {
        take.peaks = processed.peaks;
        take.totalMs = processed.durationMs;
      }
      let outcome: TakeOutcome<R>;
      try {
        outcome = { kind: 'checked', take, result: await current.check(assetId) };
      } catch (error) {
        outcome = { kind: 'checkFailed', take, error };
      }
      settle(mine, outcome);
    } catch {
      settle(mine, { kind: 'lost' });
    } finally {
      // The recording never stays; a failed delete costs storage only, and the sweep takes it.
      if (assetId !== null) deleteMediaAsset(assetId).catch(() => undefined);
    }
  }, [settle]);

  // The automatic stop listens while a take records.
  useEffect(() => {
    if (phase !== 'rec') return;
    const began = Date.now();
    const auto = createAutoStop(WORD_TIMING, ear.heard(began));
    const timer = setInterval(() => {
      const active = port.current;
      if (active === null || stage.current !== 'rec') return;
      const verdict = auto.feed(active.loudness(), Date.now() - began);
      if (verdict === 'go') return;
      clearInterval(timer);
      if (verdict === 'stop') {
        void finish();
      } else {
        active.cancel();
        settle(run.current, { kind: 'silent' });
      }
    }, AUTO_STOP_POLL_MS);
    return () => clearInterval(timer);
  }, [phase, ear, finish, settle]);

  return { phase, begin, finish };
}
