import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMonitorPoller, type MonitorSnapshot } from '../frontend/features/tests/monitorPolling';

const defer = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
type Payload = { attempts: number[] };

test('initial refresh is single-flight, failures retain last confirmed data, then recover', async () => {
  let calls = 0;
  let tick = 1000;
  let next = defer<Payload>();
  const snapshots: MonitorSnapshot<Payload>[] = [];
  const poller = createMonitorPoller(() => { calls++; return next.promise; }, snapshot => snapshots.push(snapshot), {visible: () => true, intervalMs: 60_000, now: () => tick });
  try {
    const first = poller.refresh();
    const duplicate = poller.refresh();
    assert.equal(duplicate, first);
    await Promise.resolve();
    assert.equal(calls, 1);
    next.resolve({ attempts: [1, 2] });
    await first;
    assert.deepEqual(snapshots.at(-1), {data: {attempts: [1, 2]}, loading: false, error: null, lastUpdated: 1000});
    next = defer<Payload>();
    tick = 2000;
    const failing = poller.refresh();
    next.reject(new Error('network lost'));
    await failing;
    assert.deepEqual(snapshots.at(-1), {data: {attempts: [1, 2]}, loading: false, error: 'network lost', lastUpdated: 1000});
    next = defer<Payload>();
    const recovered = poller.refresh();
    next.resolve({ attempts: [] });
    await recovered;
    assert.deepEqual(snapshots.at(-1), {data: {attempts: []}, loading: false, error: null, lastUpdated: 2000});
  } finally { poller.stop(); }
});

test('initial failure does not emit an empty attempt list or false count', async () => {
  let latest: MonitorSnapshot<Payload> | undefined;
  const poller = createMonitorPoller<Payload>(async () => { throw new Error('offline'); }, snapshot => { latest = snapshot; }, {visible: () => true, intervalMs: 60_000});
  try {
    await poller.refresh();
    assert.deepEqual(latest, {data: null, loading: false, error: 'offline', lastUpdated: null});
  } finally { poller.stop(); }
});

test('visibility pause and resume, stop drops late results', async () => {
  let visible = false;
  let calls = 0;
  let signal: AbortSignal | undefined;
  const result = defer<Payload>();
  const snapshots: MonitorSnapshot<Payload>[] = [];
  const poller = createMonitorPoller<Payload>(s => { calls++; signal = s; return result.promise; }, snapshot => snapshots.push(snapshot), {visible: () => visible, intervalMs: 60_000});
  await poller.refresh();
  assert.equal(calls, 0);
  visible = true;
  poller.visibilityChanged();
  const pending = poller.refresh();
  await Promise.resolve();
  assert.equal(calls, 1);
  visible = false;
  poller.visibilityChanged();
  const previousCount = snapshots.length;
  poller.stop();
  assert.equal(signal?.aborted, true);
  result.resolve({attempts: [10]});
  await pending;
  assert.equal(snapshots.length, previousCount);
});

test('stalled network request is aborted and a refresh is possible', async () => {
  let call = 0;
  let latest: MonitorSnapshot<Payload> | undefined;
  const poller = createMonitorPoller<Payload>(signal => {
    if (++call > 1) return Promise.resolve({attempts: [1]});
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true}));
  }, snapshot => { latest = snapshot; }, {visible: () => true, intervalMs: 60_000, timeoutMs: 10});
  try {
    await poller.refresh();
    assert.equal(latest?.error, 'Live monitor request timed out.');
    assert.equal(latest?.data, null);
    await poller.refresh();
    assert.deepEqual(latest?.data, {attempts: [1]});
    assert.equal(latest?.error, null);
  } finally { poller.stop(); }
});

test('timeout recovers even during a stalled credential lookup and ignores late responses', async () => {
  let call = 0;
  const stalled = defer<Payload>();
  let signal: AbortSignal | undefined;
  let latest: MonitorSnapshot<Payload> | undefined;
  const poller = createMonitorPoller<Payload>(requestSignal => {
    if (++call > 1) return Promise.resolve({attempts: [2]});
    signal = requestSignal;
    return stalled.promise;
  }, snapshot => { latest = snapshot; }, {visible: () => true, intervalMs: 60_000, timeoutMs: 10});
  try {
    await poller.refresh();
    assert.equal(signal?.aborted, true);
    assert.equal(latest?.error, 'Live monitor request timed out.');
    await poller.refresh();
    stalled.resolve({attempts: [1]});
    await Promise.resolve();
    assert.deepEqual(latest?.data, {attempts: [2]});
    assert.equal(latest?.error, null);
  } finally { poller.stop(); }
});