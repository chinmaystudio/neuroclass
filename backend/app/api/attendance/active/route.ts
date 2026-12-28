import { getActiveAttendanceSession } from '../../../../services/attendanceApi';
import { handleOptions, withCors } from '../../../../lib/cors';

export const runtime = 'nodejs';

export async function OPTIONS(request: Request): Promise<Response> {
  return handleOptions(request);
}

export async function GET(request: Request): Promise<Response> {
  const response = withCors(await getActiveAttendanceSession(request), request.headers.get('origin'));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
