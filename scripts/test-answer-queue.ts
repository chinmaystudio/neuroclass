import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnswerQueue, type AnswerEntry } from '../frontend/features/exam/answerQueue';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
};
type Ack = { saved: boolean; stale?: boolean; revision: number };
function fixture(initialRevisions: Record<string, number> = {}, stored: Record<string, AnswerEntry> = {}, sender?: (id: string, entry: AnswerEntry) => Promise<Ack>) {
  let storage: string | null = JSON.stringify(stored);
  const sent: Array<[string, AnswerEntry]> = [];
  const queue = new AnswerQueue({
    initialRevisions,
    read: () => storage,
    write: (next) => { storage = next; },
    send: (id, entry) => {
      sent.push([id, entry]);
      return sender ? sender(id, entry) : Promise.resolve({ saved: true, revision: entry.revision });
    },
  });
  queue.setActive(true);
  return { queue, sent, storage: () => storage };
}

test('desktop completion requires acknowledged local edits and matching receipt revisions', async () => {
  const { queue } = fixture({ a: 1 });
  assert.equal(queue.matchesReceipt(), false);
  assert.equal(queue.matchesReceipt({ a: 2 }), false);
  queue.save('a', 'edited', false);
  assert.equal(queue.matchesReceipt({ a: 2 }), false);
  await queue.flush();
  queue.clear();
  assert.equal(queue.matchesReceipt({ a: 1 }), false);
  assert.equal(queue.matchesReceipt({ a: 2 }), true);
});

test('resume initializes from server revision and supports later revision updates', async () => {
  const f = fixture({ q: 15 });
  f.queue.mergeRevisions({ q: 20 });
  f.queue.save('q', 'new', false);
  assert.equal(f.queue.localValue('q').revision, 21);
  assert.equal(await f.queue.flush(), true);
  assert.equal(f.sent[0][1].revision, 21);
  assert.equal(f.storage(), null);
});

test('concurrent flushes serialize and acknowledgement does not discard newer in-flight edit', async () => {
  const started = deferred<void>();
  const first = deferred<Ack>();
  let active = 0, maximum = 0, calls = 0;
  const f = fixture({}, {}, async (_, e) => {
    active++;
    maximum = Math.max(maximum, active);
    const n = ++calls;
    if (n === 1) started.resolve();
    const ack = n === 1 ? await first.promise : { saved: true, revision: e.revision };
    active--;
    return ack;
  });
  f.queue.save('q', 'initial', false);
  const a = f.queue.flush();
  await started.promise;
  f.queue.save('q', 'newer', true);
  const b = f.queue.flush();
  assert.equal(a, b);
  first.resolve({ saved: true, revision: 1 });
  assert.equal(await a, true);
  assert.equal(maximum, 1);
  assert.deepEqual(f.sent.map(([, e]) => e.response), ['initial', 'newer']);
  assert.equal(f.queue.hasPending(), false);
});

test('stale response persists local answer without automatically overwriting server revision', async () => {
  const f = fixture({}, {}, async (_id, e) => e.revision <= 9 ? { saved: false, stale: true, revision: 9 } : { saved: true, revision: e.revision });
  f.queue.save('q', 'offline', true);
  assert.equal(await f.queue.flush(), false);
  assert.equal(f.queue.getSnapshot().state, 'error');
  assert.equal(f.queue.hasPending(), true);
  assert.equal(JSON.parse(f.storage()!).q.response, 'offline');
  assert.equal(await f.queue.flush(), false);
  assert.equal(f.sent.length, 1);
  f.queue.save('q', 'explicit edit', false);
  assert.equal(f.queue.localValue('q').revision, 10);
  assert.equal(await f.queue.flush(), true);
});

test('invalid response is never discarded; a valid edit can recover', async () => {
  const f = fixture({}, {}, async (_, e) => {
    if (e.response === 'bad') throw { status: 400 };
    return { saved: true, revision: e.revision };
  });
  f.queue.save('q', 'bad', false);
  assert.equal(await f.queue.flush(), false);
  assert.equal(f.queue.hasPending(), true);
  assert.equal(await f.queue.flush(), false);
  assert.equal(f.sent.length, 1);
  f.queue.save('q', 'good', false);
  assert.equal(await f.queue.flush(), true);
});

test('malformed/negative acknowledgement retains pending; ordinary network failures retry', async () => {
  let n = 0;
  const f = fixture({}, {}, async (_, e) => {
    if (++n === 1) throw { status: 0 };
    if (n === 2) return { saved: false, revision: e.revision };
    return { saved: true, revision: e.revision };
  });
  f.queue.save('q', 'answer', false);
  assert.equal(await f.queue.flush(), false);
  assert.equal(f.queue.getSnapshot().state, 'offline');
  assert.equal(await f.queue.flush(), false);
  assert.equal(f.queue.hasPending(), true);
  assert.equal(await f.queue.flush(), true);
});

test('only explicit terminal conflict calls terminal callback, preserves local answers, stops sends', async () => {
  let failures = 0, terminalCalls = 0;
  const f = fixture({}, {}, async () => {
    if (++failures === 1) throw { status: 409, details: { status: 'in_progress' } };
    throw { status: 409, details: { status: 'auto_submitted' } };
  });
  f.queue.setActive(true, () => terminalCalls++);
  f.queue.save('q', 'unsaved', false);
  assert.equal(await f.queue.flush(), false);
  assert.equal(terminalCalls, 0);
  assert.equal(await f.queue.flush(), false);
  assert.equal(terminalCalls, 1);
  assert.equal(f.queue.hasPending(), true);
  assert.equal(await f.queue.flush(), false);
  assert.equal(failures, 2);
});

test('stored entries survive inactive attempts and resume with correct revision', async () => {
  const f = fixture({ q: 3 }, { q: { response: 'draft', markedForReview: false, revision: 4 } });
  f.queue.setActive(false);
  assert.equal(await f.queue.flush(), false);
  assert.equal(f.sent.length, 0);
  assert.equal(f.queue.localValue('q').response, 'draft');
  f.queue.setActive(true);
  assert.equal(await f.queue.flush(), true);
  f.queue.save('q', 'next', true);
  assert.equal(f.queue.localValue('q').revision, 5);
});

test('clear cannot let a late acknowledgement erase a subsequent local edit', async () => {
  const started = deferred<void>();
  const ack = deferred<Ack>();
  const f = fixture({}, {}, async () => { started.resolve(); return ack.promise; });
  f.queue.save('q', 'old', false);
  const p = f.queue.flush();
  await started.promise;
  f.queue.clear();
  f.queue.save('q', 'new', false);
  ack.resolve({ saved: true, revision: 1 });
  assert.equal(await p, false);
  assert.equal(f.queue.localValue('q').response, 'new');
  assert.equal(JSON.parse(f.storage()!).q.response, 'new');
});
