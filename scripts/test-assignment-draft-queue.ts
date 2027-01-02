import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AssignmentDraftQueue } from '../frontend/features/assignments/draftSaveQueue';

type Draft = { textResponse: string; code: { language: string; source: string } | null };
const code = { language: 'python', source: 'print(2)' };

test('rapid mixed edits merge and preserve an explicit empty answer', async () => {
  const sent: Array<Partial<Draft>> = [];
  const q = new AssignmentDraftQueue<Draft>(async patch => { sent.push(patch); }, () => {}, 60000);
  q.enqueue({ textResponse: 'first' });
  q.enqueue({ code });
  q.enqueue({ textResponse: '' });
  assert.equal(q.hasUnsaved(), true);
  await q.flush();
  assert.deepEqual(sent, [{ textResponse: '', code }]);
  assert.equal(q.hasUnsaved(), false);
});

test('operation drain waits for in-flight edits and serializes concurrent flushes', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const sent: Array<Partial<Draft>> = [];
  const q = new AssignmentDraftQueue<Draft>(async patch => {
    sent.push(patch);
    if (sent.length === 1) await gate;
  }, () => {}, 60000);
  q.enqueue({ textResponse: 'first' });
  const first = q.flush();
  q.enqueue({ code });
  q.enqueue({ textResponse: 'latest' });
  let completed = false;
  const second = q.flush().then(() => { completed = true; });
  await Promise.resolve();
  assert.equal(completed, false);
  assert.deepEqual(sent, [{ textResponse: 'first' }]);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(sent, [{ textResponse: 'first' }, { textResponse: 'latest', code }]);
  assert.equal(q.hasUnsaved(), false);
});

test('network failure retains all dirty fields and newer edits for explicit retry', async () => {
  const sent: Array<Partial<Draft>> = [];
  const states: string[] = [];
  let reject!: (error: Error) => void;
  const gate = new Promise<void>((_, fail) => { reject = fail; });
  const q = new AssignmentDraftQueue<Draft>(async patch => {
    sent.push(patch);
    if (sent.length === 1) await gate;
  }, status => states.push(status), 60000);
  q.enqueue({ textResponse: 'old', code });
  const first = q.flush();
  q.enqueue({ textResponse: '' });
  reject(new Error('offline'));
  await assert.rejects(first, /offline/);
  assert.equal(q.hasUnsaved(), true);
  assert.equal(states.at(-1), 'error');
  await q.flush();
  assert.deepEqual(sent, [{ textResponse: 'old', code }, { textResponse: '', code }]);
  assert.equal(states.at(-1), 'saved');
  assert.equal(q.hasUnsaved(), false);
});

