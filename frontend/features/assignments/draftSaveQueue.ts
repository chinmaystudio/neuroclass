/** One serial, debounced autosave stream. Merge fields rather than replacing
 * the last pending patch (mixed assignments have independent text/code).
 * A failed request keeps its fields dirty, with any newer edits taking priority.
 */
export class AssignmentDraftQueue<T extends Record<string, unknown>> {
  private pending: Partial<T> = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  private active: Promise<void> | undefined;
  constructor(
    private readonly save: (patch: Partial<T>) => Promise<unknown>,
    private readonly notify: (status: 'saving' | 'saved' | 'error', error?: unknown) => void,
    private readonly delay = 900,
  ) {}
  hasUnsaved() { return Boolean(this.active) || Object.keys(this.pending).length > 0; }
  enqueue(patch: Partial<T>) {
    if (!Object.keys(patch).length) return;
    this.pending = { ...this.pending, ...patch };
    this.notify('saving');
    this.clearTimer();
    this.timer = setTimeout(() => { void this.flush().catch(() => {}); }, this.delay);
  }
  private clearTimer() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }
  async flush(): Promise<void> {
    this.clearTimer();
    // Multiple callers join the same save, not multiple network requests.
    if (this.active) {
      await this.active;
      if (Object.keys(this.pending).length) await this.flush();
      return;
    }
    if (!Object.keys(this.pending).length) return;
    this.active = this.drain();
    try { await this.active; }
    finally { this.active = undefined; }
    // Edits can arrive in the microtask after drain's last operation.
    if (Object.keys(this.pending).length) await this.flush();
  }
  private async drain() {
    while (Object.keys(this.pending).length) {
      const patch = this.pending;
      this.pending = {};
      try { await this.save(patch); }
      catch (e) {
        this.pending = { ...patch, ...this.pending };
        this.notify('error', e);
        throw e;
      }
    }
    this.notify('saved');
  }
}
