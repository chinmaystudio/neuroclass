import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock('../../database/supabase', () => ({ supabase: { auth: { getUser }, from } }));
vi.mock('../../services/aiGenerationService', () => ({ aiGenerationService: {} }));

import * as feedback from '../../app/api/ai/feedback/route';
import * as generateAssignment from '../../app/api/ai/generate-assignment/route';
import * as generateTest from '../../app/api/ai/generate-test/route';
import * as classroomAnswer from '../../app/api/ai/classroom-answer/route';
import * as classroomAnalytics from '../../app/api/ai/classroom-analytics/route';
import * as projectIdea from '../../app/api/ai/project-idea/route';
import * as health from '../../app/api/health/route';
import { requireAuth } from '../../lib/requireAuth';

const ORIGIN = 'https://neuroclass.pages.dev';
const UNTRUSTED = 'https://unrelated.invalid';
const BASE = 'https://backend.example.invalid';
const TOKEN = 'synthetic-fixture-not-a-real-token';

function req(path: string, method: string, origin = ORIGIN, body?: unknown, auth?: string) {
  return new NextRequest(BASE + path, {
    method,
    headers: {
      Origin: origin,
      ...(method === 'OPTIONS' ? {
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type',
      } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(auth ? { Authorization: 'Bearer ' + auth } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: 'synthetic-user' } }, error: null });
  from.mockImplementation(() => { throw Error('Unexpected database access in fixture'); });
});

describe('deployed API route surfaces and CORS', () => {
  it.each([
    ['/api/ai/feedback', feedback.OPTIONS],
    ['/api/ai/generate-assignment', generateAssignment.OPTIONS],
    ['/api/ai/generate-test', generateTest.OPTIONS],
    ['/api/ai/classroom-answer', classroomAnswer.OPTIONS],
    ['/api/ai/classroom-analytics', classroomAnalytics.OPTIONS],
    ['/api/ai/project-idea', projectIdea.OPTIONS],
    ['/api/health', health.OPTIONS],
  ] as const)('handles trusted browser preflight and denies CORS for untrusted origin at %s', async (path, options) => {
    const r = await options(req(path, 'OPTIONS'));
    expect(r.status).toBe(204);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(r.headers.get('Access-Control-Allow-Headers')?.toLowerCase()).toContain('authorization');
    expect((await options(req(path, 'OPTIONS', UNTRUSTED))).headers.has('Access-Control-Allow-Origin')).toBe(false);
  });

  it('health is browser-readable, uncached, and excludes unauthorized origins', async () => {
    const r = await health.GET(req('/api/health', 'GET'));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ status: 'online' });
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(r.headers.get('Cache-Control')).toContain('no-store');
    expect((await health.GET(req('/api/health', 'GET', UNTRUSTED))).headers.has('Access-Control-Allow-Origin')).toBe(false);
  });

  it('shared authentication failures are readable by trusted browsers without allowing untrusted origins', async () => {
    const path = '/api/google-drive/status';
    const missing = await requireAuth(req(path, 'GET'));
    if (!('response' in missing)) throw Error('Expected unauthenticated failure');
    expect(missing.response.status).toBe(401);
    expect(missing.response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(getUser).not.toHaveBeenCalled();

    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'fixture only' } });
    const expired = await requireAuth(req(path, 'GET', ORIGIN, undefined, TOKEN));
    if (!('response' in expired)) throw Error('Expected invalid authentication failure');
    expect(expired.response.status).toBe(401);
    expect(expired.response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const untrusted = await requireAuth(req(path, 'GET', UNTRUSTED));
    if (!('response' in untrusted)) throw Error('Expected auth failure');
    expect(untrusted.response.headers.has('Access-Control-Allow-Origin')).toBe(false);
  });

  it('feedback route actually delegates to authenticated handler, rejects malformed payloads and never writes without auth', async () => {
    const path = '/api/ai/feedback';
    const missing = await feedback.POST(req(path, 'POST', ORIGIN, {}));
    expect(missing.status).toBe(401);
    expect(missing.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(getUser).not.toHaveBeenCalled();
    const invalid = await feedback.POST(req(path, 'POST', ORIGIN, { rating: 2 }, TOKEN));
    expect(invalid.status).toBe(400);
    expect(from).not.toHaveBeenCalled();
  });

  it('feedback route permits only the student-owned thread and assistant message before upserting', async () => {
    const path = '/api/ai/feedback';
    const query = req(path, 'POST', ORIGIN, { threadId: 'fixture-thread', messageId: 'fixture-assistant', rating: 1 }, TOKEN);
    const filters: unknown[][] = [];
    const upsert = vi.fn().mockResolvedValue({ error: null });
    from.mockImplementation((table: string) => {
      if (table === 'learning_feedback') return { upsert };
      const chain = {
        select() { return chain; },
        eq(...args: unknown[]) { filters.push([table, ...args]); return chain; },
        async maybeSingle() {
          return table === 'learning_threads'
            ? { data: { id: 'fixture-thread', classroom_id: 'fixture-class' }, error: null }
            : { data: { id: 'fixture-assistant', role: 'assistant' }, error: null };
        },
      };
      return chain;
    });
    const ok = await feedback.POST(query);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ success: true });
    expect(filters).toContainEqual(['learning_threads', 'student_user_id', 'synthetic-user']);
    expect(filters).toContainEqual(['learning_messages', 'thread_id', 'fixture-thread']);
    expect(filters).toContainEqual(['learning_messages', 'role', 'assistant']);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ student_user_id: 'synthetic-user', thread_id: 'fixture-thread', message_id: 'fixture-assistant', rating: 1 }), { onConflict: 'message_id,student_user_id' });
  });
});
