import { useCallback, useEffect, useState } from 'react';
import { fetchWordCheckAccess, type WordCheckAccess } from '../api/wordChecks';
import { isExperimentOn } from '../lib/experiments';
import { useAuth } from './useAuth';
import { useConnectivity } from './useConnectivity';
import { useSettings } from './useSettings';

/** «Not known now» is asked again after this long while the cards are on screen. */
export const ACCESS_RETRY_MS = 30_000;

/**
 * Credits a take was refused for, for this run of the app: the server may still call a remainder
 * too small for one check «available», and the microphone would come back to refuse again. Whose —
 * the next learner on this phone has their own.
 */
let spent: { userId: string; until: number } | null = null;

export function resetSpentWordChecks(): void {
  spent = null;
}

/** The first moment of the next UTC month: how long, when the refusal named no end. */
function nextMonth(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** The phone keeps Norwegian as `no`; the platform's courses, and its checks, are `nb`. */
export const platformLanguage = (code: string) => (code === 'no' ? 'nb' : code);

export interface WordChecks {
  /** Whether to offer a microphone for a word of this language now. */
  offeredFor: (language: string | null | undefined) => boolean;
  /** The credits ran out: no microphone until they renew (Р9 — nothing else is said or sold). */
  markSpent: (periodEnd: string | null) => void;
  /** The server will not hear this learner for a reason time does not mend. */
  markUnavailable: () => void;
  /** The server has not said yet: too early to tell the learner there will be no score. */
  asking?: boolean;
}

/**
 * Whether the cards may offer a microphone (platform plan 106, К4): the switch on «Experimental
 * features», the network, and the server's word on who pays. Asked once per sitting; until it is
 * answered, and whenever it cannot be, there is no microphone rather than one that refuses.
 *
 * The switch is the cards' own: the pronunciation mode is about saying words and asks without it
 * (`experiment: false`, К6).
 */
export function useWordCheckAccess({ experiment = true }: { experiment?: boolean } = {}): WordChecks {
  const { user, status } = useAuth();
  const { experiments } = useSettings();
  const online = useConnectivity() !== 'offline';
  const userId = status === 'signedIn' ? user?.id ?? null : null;
  const on = !experiment || isExperimentOn('cardPronunciation', experiments);
  const [access, setAccess] = useState<WordCheckAccess | null>(null);
  const [, redraw] = useState(0);

  useEffect(() => {
    setAccess(null);
  }, [userId]);

  const wanted = on && online && userId !== null && access === null;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ask = () => {
      fetchWordCheckAccess().then(
        answer => {
          if (live) setAccess(answer);
        },
        () => {
          if (live) timer = setTimeout(ask, ACCESS_RETRY_MS);
        },
      );
    };
    ask();
    return () => {
      live = false;
      if (timer !== null) clearTimeout(timer);
    };
  }, [wanted, userId]);

  const offeredFor = useCallback(
    (language: string | null | undefined) => {
      if (!on || !online || userId === null || !language || access?.available !== true) return false;
      if (spent !== null && spent.userId === userId && Date.now() < spent.until) return false;
      return access.languages.includes(platformLanguage(language));
    },
    [on, online, userId, access],
  );

  const markSpent = useCallback(
    (periodEnd: string | null) => {
      if (userId === null) return;
      spent = { userId, until: periodEnd === null ? nextMonth(Date.now()) : Date.parse(periodEnd) };
      redraw(n => n + 1);
    },
    [userId],
  );

  const markUnavailable = useCallback(() => setAccess({ available: false, periodEnd: null, languages: [] }), []);

  return { offeredFor, markSpent, markUnavailable, asking: wanted };
}
