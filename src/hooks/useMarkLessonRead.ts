import { useCallback, useRef, useState } from 'react';
import {
  buildStepCompletionRequest,
  upsertProgress,
  type ReadableContentType,
} from '../api/progress';
import { isServerOutOfReach } from '../api/isNetworkError';
import { exerciseOutboxStore } from '../store/exerciseOutboxStore';

export interface MarkLessonReadState {
  status: 'idle' | 'submitting' | 'error';
  error: Error | null;
  markAsRead: () => Promise<boolean>;
}

export function useMarkLessonRead(lessonId: string): MarkLessonReadState {
  return useMarkStepDone('LESSON', lessonId);
}

/**
 * Marks a text, a word list or a rule as gone through. Timer starts once per mount, mirroring
 * the web reader's per-item timer.
 */
export function useMarkStepDone(
  contentType: ReadableContentType,
  contentId: string,
): MarkLessonReadState {
  const startedAtRef = useRef(Date.now());
  const [status, setStatus] = useState<'idle' | 'submitting' | 'error'>('idle');
  const [error, setError] = useState<Error | null>(null);

  const markAsRead = useCallback(async (): Promise<boolean> => {
    setStatus('submitting');
    setError(null);
    const request = buildStepCompletionRequest(contentType, contentId, startedAtRef.current);
    try {
      await upsertProgress(request);
      setStatus('idle');
      return true;
    } catch (e) {
      if (isServerOutOfReach(e)) {
        // Read offline: the mark goes out with the connection (offline plan, B4), and the
        // reader moves on as if it had already.
        await exerciseOutboxStore.enqueueProgress(request);
        setStatus('idle');
        return true;
      }
      setError(e instanceof Error ? e : new Error(String(e)));
      setStatus('error');
      return false;
    }
  }, [contentType, contentId]);

  return { status, error, markAsRead };
}
