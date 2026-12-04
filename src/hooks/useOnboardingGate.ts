import { useCallback, useEffect, useState } from 'react';
import { getMyIntake, type StudentIntake } from '../api/intake';
import { onboardingStore } from '../store/onboardingStore';
import type { AuthUser } from '../store/authStore';

export type OnboardingGate =
  | { status: 'checking' }
  | { status: 'needed'; intake: StudentIntake }
  | { status: 'done' };

/**
 * Whether the signed-in learner still has the onboarding questionnaire ahead (plan 97, step 16):
 * user-profile's `onboardingCompletedAt` is the one mark, as on the web. A «done» the server once
 * gave is kept on the phone, so later starts — offline ones too — go straight in. A learner the
 * server cannot be asked about goes in as well (an unreadable questionnaire must not lock the app),
 * and is asked again on the next start. Only students take the questionnaire.
 */
export function useOnboardingGate(user: AuthUser | null, offline: boolean): OnboardingGate & { complete: () => void } {
  const [gate, setGate] = useState<OnboardingGate>({ status: 'checking' });
  const userId = user?.id ?? null;
  const isStudent = user?.roles?.includes('student') ?? false;

  useEffect(() => {
    let cancelled = false;
    if (!userId || !isStudent) {
      setGate({ status: 'done' });
      return;
    }
    setGate({ status: 'checking' });
    (async () => {
      if (await onboardingStore.isDone(userId)) {
        if (!cancelled) setGate({ status: 'done' });
        return;
      }
      if (offline) {
        if (!cancelled) setGate({ status: 'done' });
        return;
      }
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
    // `offline` only matters for the first look; coming back online does not reopen the gate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, isStudent]);

  const complete = useCallback(() => setGate({ status: 'done' }), []);
  return { ...gate, complete };
}
