import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '../../../../../database/supabase';
import { handleOptions, withCors } from '../../../../../lib/cors';
import { requireAuth } from '../../../../../lib/requireAuth';
import { lookupEnrollment } from '../../../../../modules/core/membership';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const reply = (request: NextRequest, body: unknown, status = 200) =>
  withCors(NextResponse.json(body, { status }), request.headers.get('origin'));

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if ('response' in auth) return auth.response;

  const classroomId = request.nextUrl.searchParams.get('classroomId') || '';
  if (!UUID_PATTERN.test(classroomId)) {
    return reply(request, { error: 'A valid classroom is required.' }, 400);
  }

  const { data: owned, error: ownerError } = await supabase.from('classrooms').select('id,name').eq('id', classroomId).eq('user_id', auth.userId).maybeSingle();
  if (ownerError) return reply(request, { error: 'Unable to verify classroom ownership.' }, 503);
  if (owned?.id) {
    return reply(request, { role: 'teacher', classroom: { id: owned.id, name: owned.name || 'your classroom' } });
  }
  const enrolled = await lookupEnrollment(supabase, classroomId, auth.userId, () => auth.confirmedEmail, 'id,email,user_id');
  if (enrolled.error) return reply(request, { error: 'Unable to verify classroom enrollment.' }, 503);
  if (!enrolled.data) {
    return reply(request, { error: 'You are not authorized for this classroom.' }, 403);
  }

  const { data: classroom } = await supabase.from('classrooms').select('id,name').eq('id', classroomId).maybeSingle();
  return reply(request, { role: 'student', classroom: { id: classroomId, name: classroom?.name || 'your classroom' } });
}
