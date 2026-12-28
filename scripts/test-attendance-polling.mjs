import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['frontend/components/student/attendancePolling.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  define: { 'import.meta.env': JSON.stringify({ VITE_API_URL: 'https://backend-fixture.invalid' }) },
});
const { fetchActiveAttendance } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const signal = new AbortController().signal;
let received = null;
globalThis.fetch = async (url, init) => {
  received = { url, init };
  return Response.json({ session: { id: 'fixture', radius_meters: 100 } });
};
assert.deepEqual(await fetchActiveAttendance('room / 1', 'fixture-token', signal), { id: 'fixture', radius_meters: 100 });
assert.equal(received.url, 'https://backend-fixture.invalid/api/attendance/active?classroomId=room%20%2F%201');
assert.equal(received.init.headers.Authorization, 'Bearer fixture-token');
assert.equal(received.init.signal, signal);
assert.equal(received.init.cache, 'no-store');
console.log('PASS successful typed response, encoded ID, delegated abort, no stale cache');

globalThis.fetch = async () => Response.json({ session: null });
assert.equal(await fetchActiveAttendance('a', 'x', signal), null);
console.log('PASS server-confirmed inactive session');

globalThis.fetch = async () => Response.json({ error: 'unavailable' }, { status: 503 });
await assert.rejects(fetchActiveAttendance('a', 'x', signal), /503/);
globalThis.fetch = async () => Response.json({ error: 'unauthorized' }, { status: 401 });
await assert.rejects(fetchActiveAttendance('a', 'x', signal), /401/);
globalThis.fetch = async () => Response.json({});
await assert.rejects(fetchActiveAttendance('a', 'x', signal), /Invalid/);
console.log('PASS HTTP failure and malformed body do not impersonate a successful inactive session');

globalThis.fetch = async () => { throw new TypeError('network failed'); };
await assert.rejects(fetchActiveAttendance('a', 'x', signal), /network failed/);
const interrupted = new AbortController();
globalThis.fetch = async (_, init) => new Promise((_, reject) => {
  init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
});
const pending = fetchActiveAttendance('a', 'x', interrupted.signal);
interrupted.abort();
await assert.rejects(pending, { name: 'AbortError' });
console.log('PASS recoverable network rejection and cancellation');
