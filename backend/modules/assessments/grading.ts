import { db, dbFail } from '../core/http';
import { gradeObjective, OBJECTIVE_TYPES, readConfig } from './domain';
import { assignedQuestions, loadTest } from './repo';
import { recomputeAttempt } from './teacher';
import { evaluateAttemptCoding } from '../coding/service';

type Job = { id: string; test_id: string; grading_token: string; grading_tries: number };

async function grade(job: Job) {
  const test = await loadTest(job.test_id);
  const config = readConfig(test.config);
  const questions = await assignedQuestions(test, job.id);
  if (!questions.length) throw new Error('Missing paper');
  const { data: answers, error: readError } = await db().from('attempt_answers').select('id,question_id,response,manual_score').eq('attempt_id', job.id);
  if (readError) dbFail('load submitted answers', readError);
  const byQ = new Map((answers ?? []).map((a: any) => [a.question_id, a]));
  // Grade every non-coding question; write updates concurrently (in small
  // batches) and insert unanswered questions in one request, so a submit costs
  // a handful of round trips instead of one per question.
  const updates: Array<() => PromiseLike<{ error: any }>> = [];
  const missing: Array<Record<string, unknown>> = [];
  for (const q of questions) {
    if (q.type === 'coding') continue;
    const a = byQ.get(q.id);
    if (a?.manual_score != null) continue;
    const grade = gradeObjective(q, a?.response ?? null, config.negativeMarking);
    const needsManual = grade.needsManual && Boolean(a?.response);
    const row = { auto_score: OBJECTIVE_TYPES.has(q.type) ? grade.score : null, awarded_marks: grade.score, needs_manual_review: needsManual };
    if (a) updates.push(() => db().from('attempt_answers').update(row).eq('id', a.id).is('manual_score', null));
    else missing.push({ attempt_id: job.id, question_id: q.id, response: null, ...row });
  }
  if (missing.length) {
    const { error: insertError } = await db().from('attempt_answers').insert(missing);
    if (insertError) dbFail('grade blanks', insertError);
  }
  for (let i = 0; i < updates.length; i += 8) {
    const batch = await Promise.all(updates.slice(i, i + 8).map((run) => run()));
    for (const r of batch) if (r.error) dbFail('grade objective answer', r.error);
  }
  const retry = await evaluateAttemptCoding(job.id, questions, config, job.grading_tries > 1);
  const summary = await recomputeAttempt(job.id, test, null, true, job.grading_token);
  return Boolean(retry && summary.pendingManual);
}

/** Claim a single job, including jobs interrupted by a previous instance. */
export async function processGrade(attemptId?: string) {
  const { data, error } = await db().rpc('nc_claim_exam_grade', { p_id: attemptId ?? null });
  if (error) dbFail('claim grading job', error);
  if (!data) return null;
  const job = data as Job;
  let retry = true;
  try {
    retry = await grade(job);
  } catch {
    // No response text, code or grading credentials in worker logs.
    console.error('[exam] grading interrupted', job.id, job.grading_tries);
  }
  const exhausted = retry && job.grading_tries >= 5;
  const due = retry && !exhausted
    ? new Date(Date.now() + 60_000 * 2 ** (job.grading_tries - 1)).toISOString() : null;
  const { error: releaseError } = await db().from('attempts')
    .update({ grading_due_at: due, grading_token: null })
    .eq('id', job.id).eq('grading_token', job.grading_token);
  if (releaseError) dbFail('release grading lease', releaseError);
  return exhausted ? 'attention' : retry ? 'retry' : 'complete';
}

// A duplicate submit can briefly lock the just-submitted row, so SKIP LOCKED
// may return null even though this request committed its durable grading job.
// Retry only the targeted claim, not grading or external provider execution.
// The database lease remains the single authority; a genuinely busy worker
// keeps its lease, and the scheduled worker recovers any unclaimed job.
export async function processGradeAfterSubmit(
  attemptId: string,
  claim = processGrade,
  wait: (ms: number) => Promise<void> = (ms) => new Promise(resolve => setTimeout(resolve, ms)),
) {
  for (const delay of [0, 20, 60, 120]) {
    if (delay) await wait(delay);
    const result = await claim(attemptId);
    if (result !== null) return result;
  }
  return null;
}

export async function runExamWorker(budgetMs = 45_000) {
  const end = Date.now() + budgetMs;
  const { data, error } = await db().rpc('nc_expire_exams', { p_limit: 250 });
  if (error) dbFail('expire exams', error);
  const counts = { expired: Number(data), complete: 0, attention: 0, retry: 0 };
  // Keep the external runner bounded, and never lease a batch we may not reach.
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let i = 0; i < 50 && Date.now() < end; i++) {
      const result = await processGrade();
      if (!result) break;
      counts[result]++;
    }
  }));
  if (process.env.NEUROCLASS_EXAM_EVIDENCE_CLEANUP_ENABLED === 'true' && Date.now() < end) {
    const { error: cleanupError } = await db().rpc('nc_prune_exam_events');
    if (cleanupError) dbFail('expire reviewed exam records', cleanupError);
  }
  return counts;
}
