import { AiSafetyBlockedError } from './educationalAiSafety';
import { NextRequest, NextResponse } from 'next/server';
import { withCors } from './cors';
import { requireAuth } from './requireAuth';
import { ApiError, db, rateLimit, tooMany, unavailable } from '../modules/core/http';

export function legacyAiReply(request: Request, body: unknown, status = 200): NextResponse {
  const response = withCors(NextResponse.json(body, { status }), request.headers.get('origin'));
  response.headers.set('Cache-Control', 'private, no-store');
  if (status === 429) response.headers.set('Retry-After', '60');
  return response;
}

/** Cross-instance quota fails closed when existing database RPC is unavailable. */
export async function requireAiQuota(subject: string, bucket: string, hourly: number, perMinute = 5) {
  rateLimit('ai-burst:' + bucket + ':' + subject, perMinute, 60_000);
  const { data, error } = await db().rpc('nc_rate_limit_hit', {
    p_bucket: bucket, p_subject: subject, p_window_seconds: 3600, p_max: hourly,
  });
  if (error || (data !== true && data !== false)) throw unavailable('AI quota service is temporarily unavailable. Please try again later.');
  if (!data) throw tooMany('You have reached the hourly AI limit. Please try again later.');
}

export async function requireTeacherAi(request: NextRequest, bucket: string) {
  const auth = await requireAuth(request);
  if ('response' in auth) {
    const response = withCors(auth.response, request.headers.get('origin'));
    response.headers.set('Cache-Control', 'private, no-store');
    return { response } as const;
  }
  const { data, error } = await db().from('users').select('role').eq('uid', auth.userId).maybeSingle();
  if (error) throw unavailable('Account verification is temporarily unavailable.');
  if (data?.role !== 'teacher') return { response: legacyAiReply(request, { error: 'This AI tool is for teachers.' }, 403) } as const;
  await requireAiQuota(auth.userId, bucket, 30);
  return { userId: auth.userId } as const;
}

export function legacyAiFailure(request: Request, error: unknown, fallback: string) {
  if (error instanceof AiSafetyBlockedError) return legacyAiReply(request, { error: error.message, code: 'ai_content_blocked' }, 422);
  if (error instanceof ApiError) return legacyAiReply(request, { error: error.message, code: error.code }, error.status);
  // Provider errors can contain user prompts or uploaded student data; never log raw errors.
  console.warn('[legacy-ai] request failed');
  return legacyAiReply(request, { error: fallback }, 502);
}