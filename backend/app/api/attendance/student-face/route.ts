import { verifyStudentFaceAttendance } from '../../../../services/attendanceApi';
import { handleOptions, withCors } from '../../../../lib/cors';

export const runtime = 'nodejs';

export async function OPTIONS(request: Request): Promise<Response> {
  return handleOptions(request);
}

export async function POST(request: Request): Promise<Response> {
  return withCors(await verifyStudentFaceAttendance(request), request.headers.get('origin'));
}
