import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteMediaAsset, fetchMediaAsset, uploadRecording } from '../api/media';
import {
  getSoundSessionItems,
  postSoundTake,
  soundRefusal,
  startSoundSession,
  submitSoundSession,
  type ReferenceClip,
  type SessionBudget,
  type SessionResult,
  type SoundInstruction,
  type SoundRefusal,
  type SoundSession,
  type TakeResult,
} from '../api/soundSession';
import type { Capture } from '../services/recorder';
import { dropVerdict, keepVerdict, keptVerdict } from '../services/soundSessionVerdict';
import { clearSessionOpen, hasOpenSession, markSessionOpen } from '../services/soundSessionOpenMark';
import { takeWord } from '../screens/SoundSessionScreen/soundSessionLogic';

/**
 * Where the learner is in a pronunciation session (platform plan 86, VoxOrd step 15.2) — the web's
 * `useSoundSession`, on a phone. The engine holds the truth (step, takes, ratings); this only walks
 * its answers: start → look at the step → say it → see the verdict → next step … → hand in.
 *
 *  idle        nothing begun
 *  starting    asking for a session
 *  refused     the door said no (`refusal.code`: SESSION_LIMIT, POOL_EMPTY, NOT_AVAILABLE, …)
 *  step        a step to say, with its clips and the base's instruction
 *  sending     a take is on its way and being heard
 *  verdict     the last take's answer is on screen; `next()` moves on
 *  ending      the session is over (done, or stopped by the payer); `finish()` hands it in
 *  submitting  the hand-in is on its way
 *  result      handed in; the ratings are in `result`
 *  broken      something is not right; `reload()` asks the engine where we are
 */
export type SoundSessionPhase =
  | 'idle'
  | 'starting'
  | 'refused'
  | 'step'
  | 'sending'
  | 'verdict'
  | 'ending'
  | 'submitting'
  | 'result'
  | 'broken';

/**
 * The learner's take on this phone, kept until «Next» (platform plan 91, П-24): the file to play,
 * its loudness (media-service's peaks once processed, else the recorder's envelope) and the word
 * the take was judged on. A verdict brought back after leaving (1.8-103) has none.
 */
export interface TakeRecording {
  path: string;
  totalMs: number;
  peaks: number[];
  word: string | null;
}

/** What media-service says of a processed upload; null when it could not be read. */
export interface SettledAsset {
  peaks: number[] | null;
  durationMs: number | null;
}

/** Why a take was not heard, as the screen says it. */
export type TakeNotice = 'uploadFailed' | 'notReady' | 'inaudible' | 'tryAgain' | 'stale';

export interface SoundSessionState {
  phase: SoundSessionPhase;
  session: SoundSession | null;
  budget: SessionBudget | null;
  clips: ReferenceClip[];
  instruction: SoundInstruction | null;
  /** The take the verdict screen is about. */
  take: TakeResult | null;
  /** The recording of that take, when it was made on this screen. */
  recording: TakeRecording | null;
  /** The session as it stood when that take was said — its step tells whether the word was framed. */
  heardOn: SoundSession | null;
  /** A take that did not count; the same step is still in front of the learner. */
  notice: TakeNotice | null;
  refusal: SoundRefusal | null;
  result: SessionResult | null;
  /**
   * «One more session» from the result (1.8-102): the door is asked at once, and a refusal stays
   * on the result instead of opening the start screen.
   */
  againStatus: { state: 'starting' } | { state: 'refused'; refusal: SoundRefusal } | null;
}

const INITIAL: SoundSessionState = {
  phase: 'idle',
  session: null,
  budget: null,
  clips: [],
  instruction: null,
  take: null,
  recording: null,
  heardOn: null,
  notice: null,
  refusal: null,
  result: null,
  againStatus: null,
};

/** The calls the hook makes; tests swap them. */
export interface SoundSessionApi {
  start: typeof startSoundSession;
  items: typeof getSoundSessionItems;
  take: typeof postSoundTake;
  submit: typeof submitSoundSession;
  /** Waits until media-service has made the speech variant of an upload; never throws. */
  settle: (assetId: string) => Promise<SettledAsset | null | void>;
  upload: (input: { capture: Capture; attemptId: string; filename: string }) => Promise<{ assetId: string }>;
  discard: (assetId: string) => Promise<void>;
  /** The last take's verdict on the phone until «Next» (platform plan 91, 1.8-103); never throw. */
  keepVerdict: (take: TakeResult) => Promise<void>;
  keptVerdict: (session: Pick<SoundSession, 'attemptId' | 'takeIndex'>) => Promise<TakeResult | null>;
  dropVerdict: () => Promise<void>;
  /** The phone's «a session is open» mark (1.8-110): it only picks the start button's words; never throw. */
  markOpen: (attemptId: string, expiresAt: string | null) => Promise<void>;
  clearOpen: () => Promise<void>;
  hasOpen: () => Promise<boolean>;
}

/** media-service makes the speech variant after finalize; a take heard before it is `not_ready`. */
const READY_POLL_MS = 700;
const READY_POLLS = 30;
const SETTLED = new Set(['READY', 'FAILED', 'DELETED']);

async function waitUntilProcessed(assetId: string): Promise<SettledAsset | null> {
  for (let i = 0; i < READY_POLLS; i++) {
    try {
      const asset = await fetchMediaAsset(assetId);
      if (asset.status === undefined || SETTLED.has(asset.status)) {
        return { peaks: asset.peaks ?? null, durationMs: asset.durationMs ?? null };
      }
    } catch {
      return null;
    }
    await new Promise<void>(resolve => setTimeout(resolve, READY_POLL_MS));
  }
  return null;
}

/** The take as the verdict draws it: the server's peaks when they came, else the recorder's own. */
function recordingOf(capture: Capture, settled: SettledAsset | null | void, word: string | null): TakeRecording {
  const server = settled && settled.peaks !== null && settled.peaks.length > 0 && settled.durationMs ? settled : null;
  return {
    path: capture.path,
    totalMs: server?.durationMs ?? capture.seconds * 1000,
    peaks: server?.peaks ?? capture.envelope,
    word,
  };
}

const defaultApi: SoundSessionApi = {
  start: startSoundSession,
  items: getSoundSessionItems,
  take: postSoundTake,
  submit: submitSoundSession,
  settle: waitUntilProcessed,
  upload: ({ capture, attemptId, filename }) =>
    uploadRecording({
      path: capture.path,
      mimeType: capture.mimeType,
      size: capture.size,
      attemptId,
      filename,
    }),
  discard: deleteMediaAsset,
  keepVerdict,
  keptVerdict,
  dropVerdict,
  markOpen: markSessionOpen,
  clearOpen: clearSessionOpen,
  hasOpen: hasOpenSession,
};

function extensionOf(mimeType: string): string {
  if (mimeType.includes('webm')) return 'webm';
  if (mimeType.includes('ogg')) return 'ogg';
  // a fake-microphone take (dev build) is declared as mp4 (see AudioRecorderModule.kt)
  return 'm4a';
}

const NOTICE_OF: Record<string, TakeNotice> = {
  recording_not_ready: 'notReady',
  recording_inaudible: 'inaudible',
};

/** A fault that is not the engine's refusal (network, unreadable answer) still needs a shape. */
function refusalOf(e: unknown): SoundRefusal {
  return (
    soundRefusal(e) ?? { status: 502, code: 'UNREADABLE', retryAfterMs: null, takeIndex: null }
  );
}

export interface UseSoundSessionOptions {
  /** The language to learn (`nb`). */
  language: string;
  /** The app's language: the interface and the explanations. */
  locale: string;
  api?: SoundSessionApi;
}

export function useSoundSession({ language, locale, api = defaultApi }: UseSoundSessionOptions) {
  const [state, setState] = useState<SoundSessionState>(INITIAL);
  const busy = useRef(false);
  /** A session was left open on this phone: the start screen offers to go on with it. */
  const [resumable, setResumable] = useState(false);

  useEffect(() => {
    let live = true;
    api.hasOpen().then(
      open => {
        if (live) setResumable(open);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);

  const patch = useCallback(
    (p: Partial<SoundSessionState>) => setState(s => ({ ...s, ...p })),
    [],
  );

  /** Fetch the step's clips and instruction; the session in hand is already known. */
  const showStep = useCallback(
    async (attemptId: string, extra: Partial<SoundSessionState> = {}) => {
      try {
        const { session, clips, instruction } = await api.items(attemptId, locale);
        patch({
          session,
          clips,
          instruction,
          phase: session.phase === 'done' ? 'ending' : 'step',
          ...extra,
        });
      } catch (e) {
        patch({ phase: 'broken', ...extra, refusal: refusalOf(e) });
      }
    },
    [api, locale, patch],
  );

  /**
   * A session the door let in: back on a kept verdict, at its end, or on its step. What the last
   * session left on screen (its result) stays until the new one can be drawn.
   */
  const enter = useCallback(
    async (started: Awaited<ReturnType<SoundSessionApi['start']>>) => {
      const { session, budget } = started;
      const fresh: Partial<SoundSessionState> = {
        result: null,
        againStatus: null,
        take: null,
        recording: null,
        heardOn: null,
        notice: null,
        refusal: null,
      };
      patch({ session, budget });
      api.markOpen(session.attemptId, session.expiresAt).catch(() => undefined);
      setResumable(true);
      // Left on a verdict (1.8-103): open on it again; «Next» goes on from there.
      const kept = await api.keptVerdict(session);
      if (kept !== null) {
        patch({ ...fresh, phase: 'verdict', take: { ...kept, session } });
        return;
      }
      if (session.phase === 'done') {
        patch({ ...fresh, phase: 'ending' });
        return;
      }
      await showStep(session.attemptId, { ...fresh, budget });
    },
    [api, patch, showStep],
  );

  /** Begin a session (or pick up the open one); `atomId` — the learner chose a sound. */
  const start = useCallback(
    async (atomId?: string) => {
      if (busy.current) return;
      busy.current = true;
      setState({ ...INITIAL, phase: 'starting' });
      try {
        let started: Awaited<ReturnType<SoundSessionApi['start']>>;
        try {
          started = await api.start(language, atomId);
        } catch (e) {
          patch({ phase: 'refused', refusal: refusalOf(e) });
          return;
        }
        await enter(started);
      } finally {
        busy.current = false;
      }
    },
    [api, enter, language, patch],
  );

  /**
   * «One more session» on the result (1.8-102): straight into the next session, no start screen;
   * a refusal (the day's limit, the pool) stays on the result.
   */
  const again = useCallback(
    async (atomId?: string) => {
      if (busy.current || state.phase !== 'result') return;
      busy.current = true;
      patch({ againStatus: { state: 'starting' } });
      try {
        let started: Awaited<ReturnType<SoundSessionApi['start']>>;
        try {
          started = await api.start(language, atomId);
        } catch (e) {
          patch({ againStatus: { state: 'refused', refusal: refusalOf(e) } });
          return;
        }
        await enter(started);
      } finally {
        busy.current = false;
      }
    },
    [api, enter, language, patch, state.phase],
  );

  /** Say the step: upload the take, have it heard, show the verdict. */
  const sendTake = useCallback(
    async (capture: Capture) => {
      const session = state.session;
      if (busy.current || session === null || state.phase !== 'step') return;
      busy.current = true;
      patch({ phase: 'sending', notice: null });
      const word = takeWord(session.step);
      let assetId: string | null = null;
      try {
        try {
          ({ assetId } = await api.upload({
            capture,
            attemptId: session.attemptId,
            filename: `take-${session.takeIndex}.${extensionOf(capture.mimeType)}`,
          }));
        } catch {
          patch({ phase: 'step', notice: 'uploadFailed' });
          return;
        }
        // A try that meets «not ready» still costs the sentence's daily try: wait for the variant.
        const settled = await api.settle(assetId);

        let take: TakeResult;
        try {
          take = await api.take(session.attemptId, {
            recordingAssetId: assetId,
            takeIndex: session.takeIndex,
            explanationLanguage: locale,
          });
        } catch (e) {
          const refusal = refusalOf(e);
          if (refusal.status === 409 && refusal.code === 'STALE_TAKE') {
            // Another device (or a double send) moved the session: look again, nothing is lost.
            await showStep(session.attemptId, { notice: 'stale' });
          } else if (refusal.status === 409 || refusal.status === 404) {
            patch({ phase: 'broken', refusal });
          } else {
            patch({ phase: 'step', notice: 'tryAgain', refusal });
          }
          return;
        }

        if (take.outcome === 'retry') {
          // A retry is not a try: the same step stays, with the reason.
          patch({
            session: take.session,
            phase: 'step',
            notice: NOTICE_OF[take.reason ?? ''] ?? 'tryAgain',
          });
          return;
        }
        // `stopped`: the payer cannot go on; what was measured is handed in after the verdict.
        api.keepVerdict(take).catch(() => undefined);
        patch({
          session: take.session,
          take,
          recording: recordingOf(capture, settled, word),
          heardOn: session,
          phase: 'verdict',
        });
      } finally {
        // A take is a try, not a work: it never stays. A failed delete costs only storage.
        if (assetId !== null) api.discard(assetId).catch(() => undefined);
        busy.current = false;
      }
    },
    [api, locale, patch, showStep, state.phase, state.session],
  );

  /** From the verdict to the next step, or to the end. */
  const next = useCallback(async () => {
    const session = state.session;
    if (busy.current || session === null || state.phase !== 'verdict') return;
    api.dropVerdict().catch(() => undefined);
    if (session.phase === 'done' || state.take?.outcome === 'stopped') {
      patch({ phase: 'ending', take: null, recording: null, heardOn: null });
      return;
    }
    busy.current = true;
    try {
      await showStep(session.attemptId, { take: null, recording: null, heardOn: null });
    } finally {
      busy.current = false;
    }
  }, [api, patch, showStep, state.phase, state.session, state.take]);

  /** Hand the session in: the ratings reach the learner's cards. */
  const finish = useCallback(async () => {
    const session = state.session;
    if (busy.current || session === null || state.phase !== 'ending') return;
    busy.current = true;
    patch({ phase: 'submitting' });
    try {
      const result = await api.submit(session.attemptId, locale);
      api.dropVerdict().catch(() => undefined);
      api.clearOpen().catch(() => undefined);
      setResumable(false);
      patch({ phase: 'result', result, refusal: null });
    } catch (e) {
      // 409: already handed in elsewhere; either way the learner can try again from here.
      const refusal = refusalOf(e);
      if (refusal.status === 409) {
        api.clearOpen().catch(() => undefined);
        setResumable(false);
      }
      patch({ phase: 'ending', refusal });
    } finally {
      busy.current = false;
    }
  }, [api, locale, patch, state.phase, state.session]);

  /** After a fault: ask the engine where the session stands. */
  const reload = useCallback(async () => {
    const session = state.session;
    if (busy.current || session === null) return;
    busy.current = true;
    try {
      await showStep(session.attemptId, { refusal: null });
    } finally {
      busy.current = false;
    }
  }, [showStep, state.session]);

  const reset = useCallback(() => setState(INITIAL), []);

  return { ...state, resumable, start, again, sendTake, next, finish, reload, reset };
}

export type UseSoundSessionResult = ReturnType<typeof useSoundSession>;
