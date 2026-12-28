export interface MonitorSnapshot<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  lastUpdated: number | null;
}

export const initialMonitorSnapshot = <T,>(): MonitorSnapshot<T> => ({
  data: null, loading: true, error: null, lastUpdated: null,
});

/** A single-flight poller. Failed requests retain the last confirmed snapshot;
 * stopping the poller invalidates late responses and cancels pending timers.
 */
export function createMonitorPoller<T>(
  fetchSnapshot: (signal: AbortSignal) => Promise<T>,
  publish: (snapshot: MonitorSnapshot<T>) => void,
  options: { visible: () => boolean; intervalMs?: number; timeoutMs?: number; now?: () => number },
) {
  const intervalMs = options.intervalMs ?? 10_000;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const now = options.now ?? Date.now;
  let state = initialMonitorSnapshot<T>();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let inFlight: Promise<void> | undefined;
  const update = (patch: Partial<MonitorSnapshot<T>>) => {
    if (stopped) return;
    state = { ...state, ...patch };
    publish(state);
  };

  function schedule() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (!stopped && options.visible()) timer = setTimeout(() => { void refresh(); }, intervalMs);
  }

  function refresh(): Promise<void> {
    if (!options.visible() || stopped) return Promise.resolve();
    if (inFlight) return inFlight;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    const request = new AbortController();
    controller = request;
    let timedOut = false;
    update({ loading: true });
    const timeout = new Promise<never>((_, reject) => {
      deadline = setTimeout(() => { timedOut = true; request.abort(); reject(new Error('Live monitor request timed out.')); }, timeoutMs);
    });
    inFlight = Promise.race([Promise.resolve().then(() => fetchSnapshot(request.signal)), timeout]).then((data) => {
      if (timedOut) throw new Error('Live monitor request timed out.');
      update({ data, loading: false, error: null, lastUpdated: now() });
    }).catch((reason) => {
      update({ loading: false, error: timedOut ? 'Live monitor request timed out.' : reason instanceof Error ? reason.message : 'Could not refresh the live monitor.' });
    }).finally(() => {
      if (deadline !== undefined) clearTimeout(deadline);
      deadline = undefined;
      controller = undefined;
      inFlight = undefined;
      schedule();
    });
    return inFlight;
  }

  return {
    refresh,
    visibilityChanged() {
      if (options.visible()) void refresh();
      else if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    },
    stop() {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      if (deadline !== undefined) clearTimeout(deadline);
      controller?.abort();
    },
  };
}
