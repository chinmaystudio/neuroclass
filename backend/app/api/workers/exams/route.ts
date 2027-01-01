import { runExamWorker } from '../../../../modules/assessments/grading';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return Response.json({ error: 'Worker authorization is required.' }, { status: 401 });
  }
  try {
    return Response.json(await runExamWorker(), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Exam recovery failed.' }, { status: 503 });
  }
}
