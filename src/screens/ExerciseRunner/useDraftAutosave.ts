import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { DRAFT_QUIET_MS } from './templates/draft';

/**
 * Keeps a body's unfinished work on its attempt (platform plan 91, finding 1.8-84).
 *
 * Sent after the typing has stopped for `quietMs`, and at once when the app goes to the
 * background or the body unmounts — the moments the system may unload the app with the text on
 * screen. Debounced rather than per keystroke (a request per character), and not on an interval
 * (one that ran just before the unload would leave its own length of text unsaved).
 *
 * `draft` is the body's work in the shape the template stores; `null` is nothing worth sending,
 * and nothing is sent for it — so an exercise opened and left creates no attempt. A draft equal
 * to the last one sent (or to `initial`, the draft the body was restored from) is not sent again.
 * A failed save is quiet: the text is still on screen, and the next change tries again.
 *
 * `enabled: false` (the work is being handed in, or already was) drops a pending save instead of
 * sending it: a save landing after the hand-in would be refused by the engine anyway.
 */
export function useDraftAutosave(
  draft: unknown,
  save: (draft: unknown) => Promise<unknown>,
  { enabled, initial = null, quietMs = DRAFT_QUIET_MS }: { enabled: boolean; initial?: unknown; quietMs?: number },
): void {
  const key = draft === null || draft === undefined ? null : JSON.stringify(draft);
  const lastSent = useRef<string | null>(
    initial === null || initial === undefined ? null : JSON.stringify(initial),
  );
  const latest = useRef({ key, draft, save, enabled });
  latest.current = { key, draft, save, enabled };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const now = latest.current;
    if (!now.enabled || now.key === null || now.key === lastSent.current) return;
    const before = lastSent.current;
    lastSent.current = now.key;
    now.save(now.draft).catch(() => {
      // Only forget the send if nothing newer went out since.
      if (lastSent.current === now.key) lastSent.current = before;
    });
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      return;
    }
    if (key === null || key === lastSent.current) return;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(flush, quietMs);
  }, [key, enabled, quietMs, flush]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, [flush]);
}
