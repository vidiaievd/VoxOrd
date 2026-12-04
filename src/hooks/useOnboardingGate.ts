import { useCallback, useEffect, useRef, useState } from 'react';
import { getMyIntake, type StudentIntake } from '../api/intake';
import { onboardingStore } from '../store/onboardingStore';
import type { AuthUser } from '../store/authStore';

export type OnboardingGate =
  | { status: 'checking' }
  | { status: 'needed'; intake: StudentIntake }
  | { status: 'done' };

/**
 * How long after the gate's first look a session restored offline may still turn into the
 * questionnaire once the server answers. A cold start shows the stored session as «offline»
 * until its refresh gets through (a second or two); past this the learner is busy in the app
 * and is asked on the next start instead (plan 91, 1.8-65).
 */
export const RESTORE_WINDOW_MS = 15_000;

interface FirstLook {
  userId: string;
  at: number;
  /** The server was asked (or the phone already knew «done»): the gate is settled for this run. */
  settled: boolean;
  /** Let in without asking because the session was offline. */
  provisional: boolean;
}

/**
 * Whether the signed-in learner still has the onboarding questionnaire ahead (plan 97, step 16):
 * user-profile's `onboardingCompletedAt` is the one mark, as on the web. A «done» the server once
 * gave is kept on the phone, so later starts — offline ones too — go straight in. A learner the
 * server cannot be asked about goes in as well (an unreadable questionnaire must not lock the app),
 * and is asked again on the next start. Only students take the questionnaire.
 *
 * A cold start restores the stored session as offline first and refreshes it after: a learner let
 * in on that first look is asked as soon as the session is online, within `RESTORE_WINDOW_MS`
 * (1.8-65 — a questionnaire closed half-way was otherwise never shown again).
 */
export function useOnboardingGate(
  user: AuthUser | null,
  offline: boolean,
  now: () => number = Date.now,
): OnboardingGate & { complete: () => void } {
  const [gate, setGate] = useState<OnboardingGate>({ status: 'checking' });
  const look = useRef<FirstLook | null>(null);
  const userId = user?.id ?? null;
  const isStudent = user?.roles?.includes('student') ?? false;

  useEffect(() => {
    let cancelled = false;
    if (!userId || !isStudent) {
      setGate({ status: 'done' });
      return;
    }
    if (look.current?.userId !== userId) {
      look.current = { userId, at: now(), settled: false, provisional: false };
      setGate({ status: 'checking' });
    }
    const current = look.current;
    if (current.settled) return;
    // Online again long after the start: the app is in use; the next start asks.
    if (current.provisional && (offline || now() - current.at > RESTORE_WINDOW_MS)) return;
    (async () => {
      if (await onboardingStore.isDone(userId)) {
        current.settled = true;
        if (!cancelled) setGate({ status: 'done' });
        return;
      }
      if (offline) {
        current.provisional = true;
        if (!cancelled) setGate({ status: 'done' });
        return;
      }
      current.settled = true;
      try {
        const intake = await getMyIntake();
        if (intake.onboardingCompletedAt) await onboardingStore.markDone(userId);
        if (!cancelled) setGate(intake.onboardingCompletedAt ? { status: 'done' } : { status: 'needed', intake });
      } catch {
        if (!cancelled) setGate({ status: 'done' });
      }
    })();
    return () => {
      cancelled = true;
    };
    // `now` is a clock for tests, not an input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, isStudent, offline]);

  const complete = useCallback(() => setGate({ status: 'done' }), []);
  return { ...gate, complete };
}
