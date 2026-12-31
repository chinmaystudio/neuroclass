import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { callTool, listTools } = vi.hoisted(() => ({
  callTool: vi.fn(async () => ({ ok: true })),
  listTools: vi.fn(async () => []),
}));
vi.mock('../../modules/mcp/tools', () => ({ callTool, listTools }));
import { handleMcp } from '../../modules/mcp/server';
import { __setDbForTests } from '../../modules/core/http';
import { authenticateToken } from '../../modules/tokens/service';

const token = 'nc_live_' + 'A'.repeat(32);
const id = '00000000-0000-4000-8000-000000000081';
let row: any;
let profile: any;
let tokenLookups: number;
let tokenError: {code:string}|null;
let profileError: {code:string}|null;
beforeEach(() => {
  row = { id, user_id: id, expires_at: null, revoked_at: null };
  profile = { uid: id, email: 'fixture@example.invalid', role: 'teacher' };
  tokenLookups = 0; tokenError = null; profileError = null;
  vi.clearAllMocks();
  __setDbForTests({
    from(table: string) {
      const chain = {
        select() { return chain; }, eq() { return chain; }, update() { return chain; },
        maybeSingle() {
          if (table === 'api_tokens') { tokenLookups++; return Promise.resolve({ data: row, error: tokenError }); }
          return Promise.resolve({ data: profile, error: profileError });
        },
        then(resolve: (value: unknown) => unknown) { return Promise.resolve(resolve({ error: null })); },
      };
      return chain;
    },
  } as any);
});
afterEach(() => __setDbForTests(null));

function request(body: unknown, raw = false, headers: Record<string, string> = {}) {
  return new Request('https://fixture.invalid/api/mcp', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers },
    body: raw ? String(body) : JSON.stringify(body),
  });
}
const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };

describe('MCP authorization and request bounds', () => {
  it('checks revoked and expired credentials on every call, without a cache reset', async () => {
    expect((await handleMcp(request(ping))).status).toBe(200);
    row.revoked_at = new Date().toISOString();
    expect((await handleMcp(request(ping))).status).toBe(401);
    expect(tokenLookups).toBe(2);
    row.revoked_at = null;
    row.expires_at = new Date(Date.now() - 10_000).toISOString();
    expect(await authenticateToken(token)).toBeNull();
    row.expires_at = 'invalid';
    expect(await authenticateToken(token)).toBeNull();
  });
  it('does not cache the owner profile', async () => {
    expect((await authenticateToken(token))?.user.user_metadata.role).toBe('teacher');
    profile.role = 'student';
    expect((await authenticateToken(token))?.user.user_metadata.role).toBe('student');
    profile = null;
    expect(await authenticateToken(token)).toBeNull();
  });
  it('does not mislabel the production database being unavailable as a revoked token', async () => {
    tokenError={code:'57014'};
    expect((await handleMcp(request(ping))).status).toBe(503);
    tokenError=null;profileError={code:'08000'};
    expect((await handleMcp(request(ping))).status).toBe(503);
    profileError=null;row=null;
    expect((await handleMcp(request(ping))).status).toBe(401);
  });
  it('caps actual bytes when the declared size is missing or false', async () => {
    const big = JSON.stringify({ ...ping, params: 'é'.repeat(600_000) });
    const r = await handleMcp(request(big, true, { 'content-length': '1' }));
    expect(r.status).toBe(413);
    expect((await r.json()).error.code).toBe(-32600);
    expect(callTool).not.toHaveBeenCalled();
  });
  it('rejects oversized or empty batches before any tool runs', async () => {
    const tool = { ...ping, method: 'tools/call', params: { name: 'fixture' } };
    expect((await handleMcp(request(Array(21).fill(tool)))).status).toBe(400);
    expect((await handleMcp(request([]))).status).toBe(400);
    expect(callTool).not.toHaveBeenCalled();
  });
  it('rejects invalid requests, handles malformed JSON, and does not run id-less tools', async () => {
    const malformed = await handleMcp(request('not-json', true));
    expect((await malformed.json()).error.code).toBe(-32700);
    expect((await (await handleMcp(request({ method: 'ping', id: 1 }))).json()).error.code).toBe(-32600);
    const notify = await handleMcp(request({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'fixture' } }));
    expect(notify.status).toBe(202);
    expect(callTool).not.toHaveBeenCalled();
  });
  it('preserves supported batches and does not expose unexpected exceptions', async () => {
    const result = await handleMcp(request([ping, { ...ping, id: 2, method: 'tools/list' }]));
    expect((await result.json()).map((r: any) => r.id)).toEqual([1, 2]);
    expect(result.headers.get('Cache-Control')).toBe('no-store');
    callTool.mockRejectedValueOnce(new Error('PRIVATE_FIXTURE'));
    const fail = await handleMcp(request({ ...ping, method: 'tools/call', params: { name: 'fixture' } }));
    const text = await fail.text();
    expect(text).toContain('Tool execution failed.');
    expect(text).not.toContain('PRIVATE_FIXTURE');
  });
});