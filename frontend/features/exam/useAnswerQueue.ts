import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { api } from '../lms/api';
import { AnswerQueue, type AnswerEntry } from './answerQueue';

export type { SaveState } from './answerQueue';

/**
 * Cloud autosave with a local retry buffer, scoped to one attempt.
 * Pending edits stay in storage until the server confirms the exact revision.
 */
export function useAnswerQueue(attemptId: string | null, initialRevisions: Record<string, number>, onTimeUp: () => void, active = true) {
  const timeUp = useRef(onTimeUp);
  useEffect(() => { timeUp.current = onTimeUp; }, [onTimeUp]);
  const key = attemptId ? `neuroclass:exam-queue:${attemptId}` : null;
  const queue = useMemo(() => new AnswerQueue({
    initialRevisions,
    read: () => key ? localStorage.getItem(key) : null,
    write: (data) => {
      if (!key) return;
      if (data === null) localStorage.removeItem(key);
      else localStorage.setItem(key, data);
    },
    send: (id, entry) => api.put<{ saved: boolean; stale?: boolean; revision: number }>(`attempts/${attemptId}/answers/${id}`, entry),
  // Revisions can arrive after first render; merge them below without replacing unsent work.
  }), [attemptId, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  useEffect(() => queue.mergeRevisions(initialRevisions), [queue, initialRevisions]);
  const timer = useRef<{ queue: AnswerQueue; id: number } | null>(null);

  useEffect(() => {
    queue.setActive(Boolean(attemptId && active), () => timeUp.current());
    if (!attemptId || !active) return;
    const online = () => { void queue.flush(); };
    window.addEventListener('online', online);
    const retry = window.setInterval(() => {
      if (queue.hasPending() && navigator.onLine) void queue.flush();
    }, 10_000);
    return () => {
      queue.setActive(false);
      window.removeEventListener('online', online);
      window.clearInterval(retry);
      if (timer.current?.queue === queue) {
        window.clearTimeout(timer.current.id);
        timer.current = null;
      }
    };
  }, [queue, attemptId, active]);

  const save = useCallback((questionId: string, response: AnswerEntry['response'], markedForReview: boolean, debounceMs = 600) => {
    if (!attemptId || !active) return;
    queue.save(questionId, response, markedForReview);
    if (timer.current?.queue === queue) window.clearTimeout(timer.current.id);
    timer.current = { queue, id: window.setTimeout(() => {
      if (timer.current?.queue === queue) timer.current = null;
      void queue.flush();
    }, debounceMs) };
  }, [attemptId, active, queue]);

  const flush = useCallback(() => {
    if (timer.current?.queue === queue) {
      window.clearTimeout(timer.current.id);
      timer.current = null;
    }
    return queue.flush();
  }, [queue]);

  const clear = useCallback(() => {
    if (timer.current?.queue === queue) {
      window.clearTimeout(timer.current.id);
      timer.current = null;
    }
    queue.clear();
  }, [queue]);

  return { save, flush, clear, ...snapshot, localValue: queue.localValue, hasPending: queue.hasPending };
}
