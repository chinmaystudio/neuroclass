export type AnswerEntry = { response: unknown; markedForReview: boolean; revision: number };
export type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'error';
type Ack = { saved?: boolean; stale?: boolean; revision?: number };
type SendFailure = { status?: number; details?: unknown };
type Snapshot = { state: SaveState; pendingCount: number };
type QueueOptions = {
  initialRevisions: Record<string, number>;
  read: () => string | null;
  write: (data: string | null) => void;
  send: (id: string, entry: AnswerEntry) => Promise<Ack>;
};

const validRevision = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const terminalStatuses = new Set(['submitted', 'auto_submitted', 'evaluated', 'flagged']);

/** One queue per attempt; only an explicit matching server acknowledgement removes an answer. */
export class AnswerQueue {
  private pending: Record<string, AnswerEntry> = Object.create(null);
  private revisions: Record<string, number> = Object.create(null);
  private blocked: Record<string, number> = Object.create(null);
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = { state: 'idle', pendingCount: 0 };
  private inFlight: Promise<boolean> | null = null;
  private generation = 0;
  private enabled = false;
  private terminal = false;
  private onTerminal: (() => void) | null = null;

  constructor(private options: QueueOptions) {
    this.mergeRevisions(options.initialRevisions);
    try {
      const raw: unknown = JSON.parse(options.read() || '{}');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [id, entry] of Object.entries(raw)) {
          if (!entry || typeof entry !== 'object' || !validRevision(entry.revision) || typeof entry.markedForReview !== 'boolean' || !('response' in entry)) continue;
          this.pending[id] = entry;
          this.revisions[id] = Math.max(this.revisions[id] ?? 0, entry.revision);
        }
      }
    } catch { /* Unreadable storage must not affect the cloud-backed copy. */ }
    this.snapshot = { state: this.hasPending() ? 'saving' : 'idle', pendingCount: Object.keys(this.pending).length };
  }

  mergeRevisions(revisions: Record<string, number>) {
    for (const [id, value] of Object.entries(revisions)) {
      if (validRevision(value)) this.revisions[id] = Math.max(this.revisions[id] ?? 0, value);
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = () => this.snapshot;
  hasPending = () => Object.keys(this.pending).length > 0;
  matchesReceipt = (revisions?: Record<string, number>) =>
    Boolean(revisions && typeof revisions === 'object' && !Array.isArray(revisions) &&
      !this.hasPending() && Object.entries(this.revisions).every(([id, revision]) => revisions[id] === revision));
  localValue = (id: string) => this.pending[id];

  setActive(enabled: boolean, onTerminal: (() => void) | null = null) {
    this.enabled = enabled;
    this.onTerminal = enabled ? onTerminal : null;
  }

  private publish(state: SaveState) {
    const pendingCount = Object.keys(this.pending).length;
    if (state === 'saved' && pendingCount) state = 'saving';
    if (this.snapshot.state === state && this.snapshot.pendingCount === pendingCount) return;
    this.snapshot = { state, pendingCount };
    for (const listener of this.listeners) listener();
  }

  private persist() {
    try { this.options.write(this.hasPending() ? JSON.stringify(this.pending) : null); }
    catch { return false; } // Retain in memory, continue trying cloud saves.
    return true;
  }

  save = (id: string, response: unknown, markedForReview: boolean) => {
    const revision = (this.revisions[id] ?? 0) + 1;
    this.revisions[id] = revision;
    this.pending[id] = { response, markedForReview, revision };
    delete this.blocked[id]; // Only a new explicit edit may supersede a conflict.
    this.publish(this.persist() ? 'saving' : 'error');
  };

  private async drain(generation: number): Promise<boolean> {
    if (!this.enabled || this.terminal) return !this.hasPending();
    this.publish(this.hasPending() ? 'saving' : 'saved');
    do {
      // Snapshot only this pass; a newer edit made during a send survives its ack.
      const entries = Object.entries(this.pending);
      let failure: SaveState | null = null;
      for (const [id, entry] of entries) {
        if (!this.enabled || this.terminal || generation !== this.generation) return false;
        if (this.pending[id] !== entry) continue;
        if (this.blocked[id] === entry.revision) { failure = 'error'; continue; }
        try {
          const ack = await this.options.send(id, entry);
          if (generation !== this.generation) return false;
          if (validRevision(ack?.revision)) this.revisions[id] = Math.max(this.revisions[id] ?? 0, ack.revision);
          if (ack?.saved === true && ack.revision === entry.revision) {
            if (this.pending[id] === entry) delete this.pending[id];
            this.persist();
            this.publish(this.hasPending() ? 'saving' : 'saved');
          } else {
            // Never rebase/replay stale edits over a newer answer from another tab.
            if (ack?.stale || (ack?.saved === true && ack.revision !== entry.revision)) this.blocked[id] = entry.revision;
            failure = 'error';
          }
        } catch (error) {
          if (generation !== this.generation) return false;
          const failureInfo = error as SendFailure;
          const status = failureInfo?.status;
          const details = failureInfo?.details;
          if (status === 409 && details && typeof details === 'object' && 'status' in details && typeof details.status === 'string' && terminalStatuses.has(details.status)) {
            this.terminal = true;
            this.publish('error');
            if (this.enabled) this.onTerminal?.();
            return false;
          }
          if (status === 400) this.blocked[id] = entry.revision;
          failure = status === 0 && failure !== 'error' ? 'offline' : 'error';
        }
      }
      if (failure) { this.publish(failure); return false; }
      // Newer entries created during network requests are drained serially, too.
    } while (this.hasPending() && this.enabled && !this.terminal && generation === this.generation);
    const complete = !this.hasPending() && generation === this.generation;
    this.publish(complete ? 'saved' : 'error');
    return complete;
  }

  /** Concurrent autosave/submit/online triggers share the same serial drain. */
  flush = (): Promise<boolean> => {
    if (this.inFlight) return this.inFlight;
    if (!this.enabled || this.terminal) return Promise.resolve(!this.hasPending());
    const generation = this.generation;
    // Schedule asynchronously so inFlight is installed before any subscriber/callback can re-enter.
    const run = Promise.resolve().then(() => this.drain(generation)).finally(() => {
      if (this.inFlight === run) this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  };

  clear = () => {
    this.generation++;
    this.pending = Object.create(null);
    this.blocked = Object.create(null);
    this.persist();
    this.publish('saved');
  };
}
