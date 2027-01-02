import { z } from 'zod';
import { requireExamStartAvailable } from './maintenance';
import { isDeepStrictEqual } from 'node:util';
import { badRequest, conflict, db, dbFail, forbidden, notFound, type AuthedUser } from '../core/http';
import { audit, confirmedEnrollmentEmail, requireStudent } from '../core/access';
import { exactEmailPattern, matchesLegacyEmail } from '../core/membership';
import {
  availabilityOf, buildAttemptOrder, computeExpiry, isExpired, readConfig, readSecurity,
  toStudentQuestion, validateResponse, type QuestionRow,
} from './domain';
import { assignedQuestions, durationOf, loadQuestions, loadTest, loadTestCases, loadTestWithAccess, TEST_COLUMNS, type TestRow } from './repo';
import { processGradeAfterSubmit } from './grading';

const OPEN = ['calibrating', 'in_progress'];
const FINISHED = ['submitted', 'auto_submitted', 'evaluated', 'flagged'];

export type AttemptRow = {
  forward_index: number | null; writer_id: string | null; writer_generation: number; watermark_id: string;
  submission_receipt: { id: string; attemptId: string; submittedAt: string; revisions: Record<string, number> } | null;
  id: string; test_id: string; classroom_id: string; student_id: string; student_record_id: string | null; status: string;
  started_at: string; expires_at: string | null; submitted_at: string | null; attempt_number: number;
  question_order: string[]; option_order: Record<string, string[]>; identity_status: string; identity_checks: number;
  score: number | null; max_score: number | null; percentage: number | null; warning_count: number; integrity_score: number | null;
  risk_level: string | null; proctoring_state: Record<string, any>; proctoring_baseline: Record<string, any>; consent_at: string | null;
  evaluated_at: string | null; camera_status: string | null;
};

/* ---------------------------- Student test list ---------------------------- */
export async function listStudentTests(classroomId: string, user: AuthedUser) {
  await requireStudent(classroomId, user);
  const { data, error } = await db().from('tests').select(TEST_COLUMNS).eq('classroom_id', classroomId).in('status', ['published', 'closed']).order('created_at', { ascending: false }).limit(200);
  if (error) dbFail('student tests', error);
  const tests = (data ?? []) as unknown as TestRow[];
  const ids = tests.map((t) => t.id);
  const { data: attempts, error: attemptsError } = ids.length
    ? await db().from('attempts').select('id,test_id,status,score,max_score,percentage,submitted_at,attempt_number,expires_at').in('test_id', ids).eq('student_id', user.id)
    : { data: [] as any[] };
  if (attemptsError) dbFail('list attempts', attemptsError);
  return tests.map((t) => {
    const mine = (attempts ?? []).filter((a: any) => a.test_id === t.id);
    const config = readConfig(t.config);
    const security = readSecurity(t.security);
    const open = mine.find((a: any) => OPEN.includes(a.status));
    const finished = mine.filter((a: any) => FINISHED.includes(a.status));
    const latest = finished.sort((a: any, b: any) => (b.attempt_number ?? 0) - (a.attempt_number ?? 0))[0];
    const showTotal = latest?.status === 'evaluated' && (t.results_released || config.releaseResultsImmediately);
    const availability = availabilityOf(t);
    const attemptsUsed = mine.filter((a: any) => a.status !== 'abandoned').length;
    return {
      id: t.id, title: t.title, subject: t.subject, description: t.description, instructions: t.instructions,
      durationMinutes: durationOf(t), totalMarks: Number(t.total_marks ?? 0), passingMarks: t.passing_marks === null ? null : Number(t.passing_marks),
      scheduledStart: t.scheduled_start, scheduledEnd: t.scheduled_end, examMode: t.exam_mode ?? 'standard', availability,
      proctored: security.liveProctoring || security.requireIdentityVerification || security.requireCamera,
      requirements: {
        browserOnly: !config.allowBackNavigation || security.singleDevice || security.watermark ||
          security.blockClipboard || security.tabSwitchDetection || security.requireCamera ||
          security.liveProctoring || security.requireIdentityVerification || security.requireFullscreen,
        camera: security.requireCamera || security.liveProctoring || security.requireIdentityVerification, identity: security.requireIdentityVerification, fullscreen: security.requireFullscreen },
      attemptLimit: config.attemptLimit,
      attemptsUsed,
      openAttemptId: open?.id ?? null,
      canStart: availability === 'active' && (Boolean(open) || attemptsUsed < config.attemptLimit),
      myStatus: open ? 'in_progress' : latest ? (showTotal ? 'results_published' : latest.status === 'evaluated' ? 'evaluated' : 'submitted') : availability === 'ended' ? 'missed' : 'not_started',
      result: latest && showTotal ? { attemptId: latest.id, score: latest.score === null ? null : Number(latest.score), maxScore: latest.max_score === null ? null : Number(latest.max_score), percentage: latest.percentage === null ? null : Number(latest.percentage) } : null,
      lastAttemptId: latest?.id ?? null,
      submittedAt: latest?.submitted_at ?? null,
    };
  });
}

/** All published tests across every classroom the student is enrolled in. */
export async function listAllStudentTests(user: AuthedUser) {
  const byUser = await db().from('students').select('classroom_id').eq('user_id', user.id).limit(200);
  if (byUser.error) dbFail('student classroom listing', byUser.error);
  const email = await confirmedEnrollmentEmail(user);
  const byEmail = email ? await db().from('students').select('classroom_id,user_id,email').is('user_id', null).ilike('email', exactEmailPattern(email)).limit(200) : { data: [] as any[], error: null };
  if (byEmail.error) dbFail('student classroom listing', byEmail.error);
  const classroomIds = [...new Set([...(byUser.data ?? []).map((r: any) => r.classroom_id), ...(byEmail.data ?? []).filter((r: any) => email && matchesLegacyEmail(r, email)).map((r: any) => r.classroom_id)].filter(Boolean))];
  const { data: classrooms } = classroomIds.length ? await db().from('classrooms').select('id,name').in('id', classroomIds) : { data: [] as any[] };
  const names = new Map((classrooms ?? []).map((c: any) => [c.id, c.name]));
  const lists = await Promise.all(classroomIds.map(async (id) => (await listStudentTests(id, user).catch(() => [])).map((t) => ({ ...t, classroomId: id, classroomName: names.get(id) ?? 'Classroom' }))));
  return lists.flat();
}

/* ---------------------------- Attempt lifecycle ---------------------------- */
async function loadOwnAttempt(attemptId: string, user: AuthedUser): Promise<{ attempt: AttemptRow; test: TestRow }> {
  const { data, error } = await db().from('attempts').select('*').eq('id', attemptId).maybeSingle();
  if (error) dbFail('load attempt', error);
  // Identical response whether the attempt is missing or belongs to someone else.
  if (!data || data.student_id !== user.id) throw notFound('Attempt not found.');
  const test = await loadTest(data.test_id);
  if (OPEN.includes(data.status) && data.writer_id && data.writer_id !== user.examWriter)
    throw conflict('This attempt is active in another browser. Request a transfer from your teacher.', { transfer: true });
  // Re-check enrolment on every request: removed students lose access immediately.
  await requireStudent(test.classroom_id, user).catch(() => { throw notFound('Attempt not found.'); });
  return { attempt: data as AttemptRow, test };
}

export async function startAttempt(testId: string, user: AuthedUser) {
  const { test, access } = await loadTestWithAccess(testId, user);
  if (access.role !== 'student') throw forbidden('Only enrolled students can take this test.');
  const availability = availabilityOf(test);
  if (availability === 'scheduled') throw conflict('This test has not opened yet.', { opensAt: test.scheduled_start });
  if (availability !== 'active') throw conflict('This test is no longer accepting attempts.');
  const config = readConfig(test.config);
  const security = readSecurity(test.security);

  const { data: mine, error } = await db().from('attempts').select('id,status,attempt_number,created_at').eq('test_id', testId).eq('student_id', user.id);
  if (error) dbFail('existing attempts', error);
  const open = (mine ?? []).find((a: any) => OPEN.includes(a.status));
  if (open) return getAttemptState(open.id, user);
  requireExamStartAvailable();
  const used = (mine ?? []).filter((a: any) => a.status !== 'abandoned').length;
  if (used >= config.attemptLimit) throw conflict(`You have used all ${config.attemptLimit} attempt${config.attemptLimit === 1 ? '' : 's'} for this test.`);

  if (security.singleDevice && !user.examWriter) throw conflict('Open this exam in the updated web portal to start a secure session.');
  const questions = await loadQuestions(testId);
  if (!questions.length) throw conflict('This test has no questions yet.');
  const attemptId = crypto.randomUUID();
  const { questionOrder, optionOrder } = buildAttemptOrder(questions, config, attemptId);
  const needsIdentity = security.requireIdentityVerification;
  const needsSetup = needsIdentity || security.requireCamera || security.liveProctoring || security.requireFullscreen;
  const now = new Date();
  const insert = await db().from('attempts').insert({
    id: attemptId,
    test_id: testId,
    paper_version: test.paper_version,
    writer_id: security.singleDevice ? user.examWriter : null,
    classroom_id: test.classroom_id,
    student_id: user.id,
    student_record_id: access.enrollment.id,
    attempt_number: used + 1,
    status: needsSetup ? 'calibrating' : 'in_progress',
    started_at: now.toISOString(),
    expires_at: needsSetup ? null : computeExpiry(now, durationOf(test), test.scheduled_end).toISOString(),
    question_order: questionOrder,
    option_order: optionOrder,
    identity_status: needsIdentity ? 'pending' : 'not_required',
    answers: {},
    violations: [],
    last_activity_at: now.toISOString(),
  });
  if (insert.error) {
    // Unique index on open attempts: a parallel request already created one.
    if (insert.error.code === '23505') {
      const { data: again } = await db().from('attempts').select('id').eq('test_id', testId).eq('student_id', user.id).in('status', OPEN).maybeSingle();
      if (again) return getAttemptState(again.id, user);
    }
    dbFail('create attempt', insert.error);
  }
  await audit({ actor: user.id, classroomId: test.classroom_id, entityType: 'attempt', entityId: attemptId, action: 'start', details: { attemptNumber: used + 1 } });
  return getAttemptState(attemptId, user);
}

/** Records explicit consent to camera monitoring before setup continues. */
export async function recordConsent(attemptId: string, user: AuthedUser) {
  const { attempt } = await loadOwnAttempt(attemptId, user);
  if (!OPEN.includes(attempt.status)) throw conflict('This attempt is no longer active.');
  await db().from('attempts').update({ consent_at: new Date().toISOString() }).eq('id', attemptId);
  return { consentAt: new Date().toISOString() };
}

/** Starts the server timer once the pre-exam checks are complete. */
export async function beginAttempt(attemptId: string, user: AuthedUser, raw: unknown = {}) {
  const { attempt, test } = await loadOwnAttempt(attemptId, user);
  if (attempt.status === 'in_progress') return getAttemptState(attemptId, user);
  if (attempt.status !== 'calibrating') throw conflict('This attempt has already finished.');
  requireExamStartAvailable();
  const security = readSecurity(test.security);
  if ((security.requireCamera || security.liveProctoring || security.requireIdentityVerification) && !attempt.consent_at) throw conflict('Please review and accept the monitoring notice first.');
  if (security.requireIdentityVerification) {
    if (attempt.identity_status === 'failed') throw forbidden('Identity verification failed. Ask your teacher to review your attempt.');
    if (attempt.identity_status === 'pending') throw conflict('Verify your identity with the camera before starting.');
    if (attempt.identity_status === 'manual_review' && security.proctoringFailurePolicy === 'block') throw conflict('Face verification is unavailable and this test requires it. Ask your teacher to approve your identity.');
  }
  // Browser signals are advisory, not proof that a modified client is in full
  // screen. Do not start a newly calibrated exam without an explicit signal.
  const signals = z.object({ fullscreen: z.boolean().optional(), visible: z.boolean().optional() }).safeParse(raw);
  if (!signals.success) throw badRequest('Invalid exam readiness signals.');
  if (security.requireFullscreen && (signals.data.fullscreen !== true || signals.data.visible !== true)) {
    throw conflict('Enter full screen and keep the exam tab visible before starting.');
  }
  if (availabilityOf(test) !== 'active') throw conflict('This test is no longer accepting attempts.');
  const now = new Date();
  const expiresAt = computeExpiry(now, durationOf(test), test.scheduled_end);
  const { data, error } = await db().from('attempts').update({ status: 'in_progress', started_at: now.toISOString(), expires_at: expiresAt.toISOString(), last_activity_at: now.toISOString() }).eq('id', attemptId).eq('status', 'calibrating').select('id');
  if (error) dbFail('begin attempt', error);
  if (!data?.length) return getAttemptState(attemptId, user);
  await audit({ actor: user.id, classroomId: test.classroom_id, entityType: 'attempt', entityId: attemptId, action: 'begin', details: { expiresAt: expiresAt.toISOString() } });
  return getAttemptState(attemptId, user);
}

/** Resume-safe state: questions in this attempt's order, saved answers, server deadline. */
export async function getAttemptState(attemptId: string, user: AuthedUser) {
  let { attempt, test } = await loadOwnAttempt(attemptId, user);
  const config = readConfig(test.config);
  if (attempt.status === 'in_progress' && isExpired(attempt.expires_at, new Date(), config.submissionGraceSeconds)) {
    await finalizeAttempt(attempt, test, 'timeout');
    ({ attempt, test } = await loadOwnAttempt(attemptId, user));
  }
  const security = readSecurity(test.security);
  const base = {
    attempt: {
      id: attempt.id, status: attempt.status, attemptNumber: attempt.attempt_number, startedAt: attempt.started_at, expiresAt: attempt.expires_at,
      recoveryScope: attempt.watermark_id + '.' + attempt.writer_generation,
      watermark: security.watermark ? attempt.watermark_id.slice(0,8).toUpperCase() : null, receipt: attempt.submission_receipt, identityStatus: attempt.identity_status, consentAt: attempt.consent_at, warningCount: attempt.warning_count,
    },
    serverTime: new Date().toISOString(),
    test: {
      id: test.id, title: test.title, instructions: test.instructions, description: test.description, durationMinutes: durationOf(test), totalMarks: Number(test.total_marks ?? 0),
      examMode: test.exam_mode ?? 'standard', allowBackNavigation: config.allowBackNavigation,
      security: { singleDevice: security.singleDevice, watermark: security.watermark, requireCamera: security.requireCamera || security.liveProctoring || security.requireIdentityVerification, requireIdentityVerification: security.requireIdentityVerification, livenessCheck: security.livenessCheck, requireFullscreen: security.requireFullscreen, tabSwitchDetection: security.tabSwitchDetection, blockClipboard: security.blockClipboard, liveProctoring: security.liveProctoring, identityRecheckSeconds: security.identityRecheckSeconds, proctoringFailurePolicy: security.proctoringFailurePolicy, cameraDisconnectPolicy: security.cameraDisconnectPolicy, fullscreenExitPolicy: security.fullscreenExitPolicy, thresholds: security.thresholds },
    },
  };
  // Questions are only revealed once the timer is running.
  if (attempt.status !== 'in_progress') return { ...base, questions: [], answers: {} };

  const questions = await loadQuestions(test.id);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const order = (attempt.question_order?.length ? attempt.question_order : questions.map((q) => q.id)).filter((id) => byId.has(id));
  const position = attempt.forward_index;
  const visible = position == null ? order : order.slice(position, position + 1);
  const samples = await loadTestCases(questions.filter((q) => visible.includes(q.id) && q.type === 'coding').map((q) => q.id), false);
  const { data: answers, error: stateError } = await db().from('attempt_answers').select('question_id,response,marked_for_review,revision,saved_at').eq('attempt_id', attemptId);
  if (stateError) dbFail('resume answers', stateError);
  return {
    ...base,
    ...(position == null ? {} : { forward: {
      position, total: order.length,
      previousAnswered: (answers ?? []).filter((a: any) => a.response != null && order.indexOf(a.question_id) < position).length,
    } }),
    questions: visible.map((id) => toStudentQuestion(byId.get(id)!, attempt.option_order?.[id], samples.filter((s) => s.question_id === id))),
    answers: Object.fromEntries((answers ?? []).filter((a: any) => visible.includes(a.question_id)).map((a: any) => [a.question_id, { response: a.response, markedForReview: a.marked_for_review, revision: a.revision, savedAt: a.saved_at }])),
  };
}

// The current question ID makes a retry safe after a lost response. A stale
// tab can refresh the current question, but cannot skip another question.
export async function advanceQuestion(attemptId: string, user: AuthedUser, raw: unknown) {
  const { questionId } = z.object({ questionId: z.string().uuid() }).parse(raw);
  const { attempt, test } = await loadOwnAttempt(attemptId, user);
  const pos = attempt.forward_index;
  if (pos == null || attempt.status !== 'in_progress' || readConfig(test.config).allowBackNavigation)
    throw conflict('This attempt cannot advance.');
  if (isExpired(attempt.expires_at, new Date(), 0)) throw conflict('Time is up.');
  if (attempt.question_order[pos] !== questionId) {
    if (pos > 0 && attempt.question_order[pos - 1] === questionId) return getAttemptState(attemptId, user);
    throw conflict('Reload this attempt to continue.');
  }
  if (pos + 1 >= attempt.question_order.length) throw conflict('This is the final question.');
  const { error } = await db().from('attempts').update({ forward_index: pos + 1 })
    .eq('id', attemptId).eq('writer_generation', attempt.writer_generation)
    .eq('forward_index', pos).eq('status', 'in_progress').select('id');
  if (error) dbFail('advance question', error);
  return getAttemptState(attemptId, user);
}

const answerSchema = z.object({
  response: z.unknown(),
  markedForReview: z.boolean().default(false),
  revision: z.number().int().min(0).max(1_000_000).optional(),
});

export async function saveAnswer(attemptId: string, questionId: string, user: AuthedUser, raw: unknown) {
  const { attempt, test } = await loadOwnAttempt(attemptId, user);
  const input = answerSchema.parse(raw);
  const config = readConfig(test.config);
  if (attempt.status !== 'in_progress') throw conflict('This attempt is not accepting answers.', { status: attempt.status });
  // Small grace so answers already in flight at the deadline are not lost.
  if (isExpired(attempt.expires_at, new Date(), config.submissionGraceSeconds)) {
    await finalizeAttempt(attempt, test, 'timeout');
    throw conflict('Time is up. Your saved answers have been submitted.', { status: 'auto_submitted' });
  }
  if (attempt.forward_index != null && attempt.question_order[attempt.forward_index] !== questionId)
    throw conflict('Only the current question accepts changes.');
  if (!attempt.question_order.includes(questionId)) throw notFound('Question not found in this attempt.');
  const { data: question, error: questionError } = await db().from('test_questions').select('id,type').eq('id', questionId).eq('test_id', test.id).maybeSingle();
  if (questionError) dbFail('read question', questionError);
  if (!question) throw notFound('Question not found in this attempt.');
  let response: unknown;
  try {
    response = validateResponse(question.type, input.response);
  } catch (error) {
    throw badRequest(error instanceof Error ? error.message : 'Answer is not valid for this question type.');
  }
  if (question.type === 'coding' && response && !(readQuestionLanguages(await loadQuestions(test.id), questionId) ?? []).includes((response as any).language)) {
    throw badRequest('That language is not allowed for this question.');
  }

  // Compare-and-swap against the last observed revision. A concurrent writer
  // cannot replace a newer cloud answer, even if it read the old row first.
  // Replaying exactly the same revision/content is an idempotent acknowledgement;
  // equal revisions with different contents require explicit conflict resolution.
  for (let tryNumber = 0; tryNumber < 5; tryNumber++) {
    const { data: existing, error: readError } = await db().from('attempt_answers').select('id,revision,response,marked_for_review,saved_at').eq('attempt_id', attemptId).eq('question_id', questionId).maybeSingle();
    if (readError) dbFail('read answer revision', readError);
    if (existing && input.revision !== undefined && input.revision <= existing.revision) {
      if (input.revision === existing.revision && isDeepStrictEqual(response, existing.response) && input.markedForReview === existing.marked_for_review) {
        return { saved: true, revision: existing.revision, savedAt: existing.saved_at };
      }
      return { saved: false, stale: true, revision: existing.revision };
    }
    const revision = input.revision ?? (existing?.revision ?? 0) + 1;
    const row = { writer_generation: attempt.writer_generation, response, marked_for_review: input.markedForReview, revision, saved_at: new Date().toISOString() };
    const result = existing
      ? await db().from('attempt_answers').update(row).eq('id', existing.id).eq('revision', existing.revision).select('id')
      : await db().from('attempt_answers').insert({ attempt_id: attemptId, question_id: questionId, ...row }).select('id');
    if (result.error) {
      if (result.error.code === '23505') continue;
      if (result.error.code === 'NC003') throw conflict('The active session or question changed. Reload to continue.');
      dbFail('save answer', result.error);
    }
    if (!result.data?.length) continue;
    await db().from('attempts').update({ last_activity_at: row.saved_at }).eq('id', attemptId).lt('last_activity_at', row.saved_at);
    return { saved: true, revision, savedAt: row.saved_at };
  }
  throw conflict('Concurrent answer updates prevented this save. Retry after checking the latest saved answer.');
}

function readQuestionLanguages(questions: QuestionRow[], questionId: string) {
  return questions.find((q) => q.id === questionId)?.coding?.languages;
}

export async function saveAnswersBatch(attemptId: string, user: AuthedUser, raw: unknown) {
  const { answers } = z.object({ answers: z.array(answerSchema.extend({ questionId: z.string().uuid() })).max(300) }).parse(raw);
  const results = [];
  for (const a of answers) {
    try {
      results.push({ questionId: a.questionId, ...(await saveAnswer(attemptId, a.questionId, user, a)) });
    } catch (error) {
      results.push({ questionId: a.questionId, saved: false, error: error instanceof Error ? error.message : 'failed' });
      if ((error as any)?.status === 409) break;
    }
  }
  return { results };
}

export async function submitAttempt(attemptId: string, user: AuthedUser) {
  const { attempt, test } = await loadOwnAttempt(attemptId, user);
  if (FINISHED.includes(attempt.status)) return { alreadySubmitted: true, ...(await resultView(attempt, test)) };
  if (attempt.status !== 'in_progress') throw conflict('This attempt cannot be submitted.');
  const won = await finalizeAttempt(attempt, test, 'student');
  const { attempt: fresh } = await loadOwnAttempt(attemptId, user);
  return { alreadySubmitted: !won, ...(await resultView(fresh, test)) };
}

/** The receipt and grading job commit together, before any external grading. */
export async function finalizeAttempt(attempt: AttemptRow, test: TestRow, source: 'student' | 'timeout'): Promise<boolean> {
  const { data: won, error } = source === 'timeout'
    ? await db().rpc('nc_submit_exam', { p_id: attempt.id, p_student: attempt.student_id, p_timeout_only: true })
    : await db().rpc('nc_submit_session', { p_id: attempt.id, p_student: attempt.student_id, p_writer: attempt.writer_id });
  if (error) dbFail('submit exam', error);
  if (!won) return false;
  const reason = isExpired(attempt.expires_at) ? 'timeout' : source;
  await audit({ actor: attempt.student_id, classroomId: test.classroom_id, entityType: 'attempt', entityId: attempt.id, action: 'submit.' + reason });
  await processGradeAfterSubmit(attempt.id).catch(() => console.error('[exam] queued for recovery', attempt.id));
  return true;
}

async function resultView(attempt: AttemptRow, test: TestRow) {
  const config = readConfig(test.config);
  const released = Boolean(test.results_released) || config.releaseResultsImmediately;
  const base = { receipt: attempt.submission_receipt, attemptId: attempt.id, status: attempt.status, submittedAt: attempt.submitted_at, resultsReleased: released && attempt.status === 'evaluated' };
  if (!base.resultsReleased) return base;
  return { ...base, score: attempt.score === null ? null : Number(attempt.score), maxScore: attempt.max_score === null ? null : Number(attempt.max_score), percentage: attempt.percentage === null ? null : Number(attempt.percentage), passingMarks: test.passing_marks === null ? null : Number(test.passing_marks) };
}

export async function attemptResult(attemptId: string, user: AuthedUser) {
  const { attempt, test } = await loadOwnAttempt(attemptId, user);
  if (!FINISHED.includes(attempt.status)) throw conflict('This attempt has not been submitted yet.');
  const view = await resultView(attempt, test);
  const summary = { ...view, test: { id: test.id, title: test.title, totalMarks: Number(test.total_marks ?? 0) } };
  if (!view.resultsReleased) return summary;
  // Scores and question review have distinct release policies. The RPC
  // serializes disclosure against new starts, extensions and reopening.
  const { data: review, error } = await db().rpc('nc_open_exam_review', { p_test_id: test.id });
  if (error) dbFail('check review eligibility', error);
  if (!review) return { ...summary, reviewPending: true, breakdown: [] };
  const config = readConfig(test.config);
  const questions = await assignedQuestions(test, attemptId, attempt.question_order);
  const { data: answers, error: resultError } = await db().from('attempt_answers').select('question_id,response,awarded_marks,feedback,evaluation').eq('attempt_id', attemptId);
  if (resultError) dbFail('load grade breakdown', resultError);
  const byQ = new Map((answers ?? []).map((a: any) => [a.question_id, a]));
  return {
    ...view,
    test: { id: test.id, title: test.title, totalMarks: Number(test.total_marks ?? 0) },
    breakdown: questions.map((q) => {
      const a = byQ.get(q.id);
      return {
        questionId: q.id, prompt: q.prompt, type: q.type, marks: Number(q.marks), awardedMarks: a?.awarded_marks === null || a?.awarded_marks === undefined ? null : Number(a.awarded_marks), feedback: a?.feedback ?? null,
        response: a?.response ?? null,
        options: q.options,
        // Correct answers are revealed only if the teacher enabled it.
        correctOptionIds: config.showCorrectAnswers ? q.answer_key?.correctOptionIds ?? null : null,
        modelAnswer: config.showCorrectAnswers ? q.answer_key?.modelAnswer ?? q.answer_key?.acceptedAnswers?.[0] ?? (q.answer_key?.value ?? null) : null,
        explanation: config.showCorrectAnswers ? q.explanation : null,
        // Only pass/fail per hidden case is visible to students.
        coding: q.type === 'coding' && a?.evaluation ? { passed: a.evaluation.passed, total: a.evaluation.total, status: a.evaluation.status } : null,
      };
    }),
  };
}

export async function submitAppeal(attemptId: string, user: AuthedUser, raw: unknown) {
  const { attempt, test } = await loadOwnAttempt(attemptId, user);
  if (!FINISHED.includes(attempt.status)) throw conflict('You can appeal after submitting.');
  const { reason } = z.object({ reason: z.string().trim().min(5).max(4000) }).parse(raw);
  const { count } = await db().from('assessment_appeals').select('id', { count: 'exact', head: true }).eq('attempt_id', attemptId).eq('status', 'open');
  if ((count ?? 0) > 0) throw conflict('You already have an open appeal for this attempt.');
  const { data, error } = await db().from('assessment_appeals').insert({ attempt_id: attemptId, classroom_id: test.classroom_id, student_user_id: user.id, reason }).select('id,status,created_at').single();
  if (error) dbFail('create appeal', error);
  await audit({ actor: user.id, classroomId: test.classroom_id, entityType: 'appeal', entityId: data.id, action: 'create' });
  return data;
}

export { loadOwnAttempt };

export async function requestTransfer(testId: string, user: AuthedUser) {
  const { access } = await loadTestWithAccess(testId, user);
  if (access.role !== 'student' || !user.examWriter) throw forbidden('Use the web portal.');
  const { data: row, error } = await db().from('attempts').select('id,writer_id,writer_generation')
    .eq('test_id', testId).eq('student_id', user.id).in('status', OPEN).maybeSingle();
  if (error) dbFail('find active exam', error);
  if (!row?.writer_id || row.writer_id === user.examWriter) throw conflict('Reload the exam to check its status.');
  const code = crypto.randomUUID();
  const { data, error: failure } = await db().from('attempts')
    .update({ requested_writer: user.examWriter, request_code: code, requested_at: new Date().toISOString() })
    .eq('id', row.id).eq('writer_generation', row.writer_generation).in('status', OPEN).select('id').maybeSingle();
  if (failure) dbFail('request exam transfer', failure);
  if (!data) throw conflict('Reload the exam to check its status.');
  return { code: code.slice(0,8).toUpperCase() };
}
