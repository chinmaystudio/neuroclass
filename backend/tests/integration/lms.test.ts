import { processGrade, processGradeAfterSubmit, runExamWorker } from '../../modules/assessments/grading';
/**
 * End-to-end API tests for the consolidated LMS against a real PostgreSQL
 * database (see prepare-db.sh). Run with:
 *   TEST_DATABASE_URL=postgres://... npx vitest run tests/integration
 * The suite is skipped when TEST_DATABASE_URL is not set.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PgSupabase } from './pgSupabase';
import { __setDbForTests } from '../../modules/core/http';
import { __setProviderForTests, type ExecutionProvider } from '../../modules/coding/executor';
import { dispatch } from '../../modules/router';

const URL_ = process.env.TEST_DATABASE_URL;
const suite = URL_ ? describe : describe.skip;

const CLASS_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const CLASS_B = 'bbbbbbbb-2222-4222-8222-222222222222';
const T_A = { id: '0a000000-0000-4000-8000-00000000000a', email: 'teacher.a@school.test', token: 'token-teacher-a-0123456789' };
const T_B = { id: '0b000000-0000-4000-8000-00000000000b', email: 'teacher.b@school.test', token: 'token-teacher-b-0123456789' };
const S_A = { id: '5a000000-0000-4000-8000-00000000005a', email: 'student.a@school.test', token: 'token-student-a-0123456789', record: '5a5a5a5a-0000-4000-8000-000000000001' };
const S_B = { id: '5b000000-0000-4000-8000-00000000005b', email: 'student.b@school.test', token: 'token-student-b-0123456789', record: '5b5b5b5b-0000-4000-8000-000000000002' };
const S_A2 = { id: '5c000000-0000-4000-8000-00000000005c', email: 'student.a2@school.test', token: 'token-student-a2-012345678', record: '5c5c5c5c-0000-4000-8000-000000000003' };

let pg: PgSupabase;

/** What the browser liveness check (head turn + blink) reports. */
const LIVE = JSON.stringify({ passed: true, durationMs: 4200, maxYawNegative: -26, maxYawPositive: 24, blinks: 1, frames: 46 });

async function call(method: string, path: string, token: string | null, body?: unknown, form?: FormData, writer?: string) {
  const headers: Record<string, string> = {};
  if (writer) headers['X-NC-Exam-Session']=writer;
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (form) {
    const req = new Request('http://local/x', { method: 'POST', body: form });
    const buf = await req.arrayBuffer();
    headers['content-type'] = req.headers.get('content-type')!;
    headers['content-length'] = String(buf.byteLength);
    payload = buf;
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['content-type'] = 'application/json';
  }
  const res = await dispatch(new Request(`http://local/api/v1/${path}`, { method, headers, body: payload }), path.split('/'));
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json as any };
}

const mcq = (prompt: string, correct: number, marks = 2) => ({ type: 'mcq', prompt, marks, options: ['A', 'B', 'C'].map((t, i) => ({ text: t, isCorrect: i === correct })) });

suite('consolidated LMS (integration)', () => {
  const realFetch = globalThis.fetch;

  beforeAll(async () => {
    pg = new PgSupabase(URL_!);
    __setDbForTests(pg as any);
    for (const u of [T_A, T_B, S_A, S_B, S_A2]) pg.users.set(u.token, { id: u.id, email: u.email });
    await pg.pool.query(`
      INSERT INTO public.classrooms (id, name, code, user_id) VALUES ($1, 'Physics A', 'PHYA01', $3), ($2, 'Chemistry B', 'CHMB01', $4);
      `.replace(/\$1/g, `'${CLASS_A}'`).replace(/\$2/g, `'${CLASS_B}'`).replace(/\$3/g, `'${T_A.id}'`).replace(/\$4/g, `'${T_B.id}'`));
    await pg.pool.query(`INSERT INTO public.students (id, classroom_id, user_id, name, email, face_registration_status) VALUES
      ('${S_A.record}', '${CLASS_A}', '${S_A.id}', 'Asha', '${S_A.email}', 'REGISTERED'),
      ('${S_B.record}', '${CLASS_B}', '${S_B.id}', 'Bilal', '${S_B.email}', 'REGISTERED'),
      ('${S_A2.record}', '${CLASS_A}', NULL, 'Chen', '${S_A2.email}', NULL)`);
    process.env.AI_SERVICE_URL = 'https://face.test';
    process.env.AI_SERVICE_SECRET = 'face-secret';
    // Stub only the face service; everything else must not leave the process.
    globalThis.fetch = vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      if (url.startsWith('https://face.test')) {
        const form = init.body as FormData;
        const target = String(form.get('target_student_id'));
        const mode = (globalThis as any).__faceMode ?? 'match';
        const results = mode === 'none' ? [] : mode === 'two' ? [{ student_id: target, similarity: 0.9, bbox: [1, 1, 50, 50] }, { student_id: null, similarity: 0, bbox: [60, 1, 100, 50] }] : [{ student_id: mode === 'match' ? target : 'someone-else', similarity: 0.88, bbox: [10, 20, 110, 140] }];
        return new Response(JSON.stringify({ results }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      throw new Error(`Unexpected network call in test: ${url}`);
    }) as any;
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    __setDbForTests(null);
    __setProviderForTests(null);
    await pg.pool.end();
  });

  let testId = '';
  let questionIds: string[] = [];

  describe('Scenario A — normal classroom test', () => {
    it('rejects unauthenticated requests', async () => {
      expect((await call('GET', `classrooms/${CLASS_A}/tests`, null)).status).toBe(401);
      expect((await call('GET', `classrooms/${CLASS_A}/tests`, 'not-a-real-token-123456789')).status).toBe(401);
    });

    it('teacher creates, fills and publishes a test in Classroom A', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, {
        title: 'Kinematics quiz', durationMinutes: 30, passingMarks: 4, instructions: 'No notes.',
        config: { attemptLimit: 1, negativeMarking: true }, security: { requireFullscreen: true, requireIdentityVerification: true, requireCamera: true, liveProctoring: true },
      });
      expect(created.status).toBe(200);
      expect(created.body.status).toBe('draft');
      testId = created.body.id;

      const early = await call('POST', `tests/${testId}/publish`, T_A.token, {});
      expect(early.status).toBe(400); // no questions yet

      const saved = await call('PUT', `tests/${testId}/questions`, T_A.token, [
        mcq('Unit of acceleration?', 1, 2),
        { type: 'numerical', prompt: 'g in m/s^2 (1 dp)?', marks: 2, numericAnswer: 9.8, numericTolerance: 0.05 },
        { type: 'short_answer', prompt: 'Who wrote Principia?', marks: 1, acceptedAnswers: ['Isaac Newton', 'Newton'] },
        { type: 'long_answer', prompt: 'Explain inertia.', marks: 3, modelAnswer: 'Resistance to change in motion' },
      ]);
      expect(saved.status).toBe(200);
      expect(saved.body.totalMarks).toBe(8);
      questionIds = saved.body.questions.map((q: any) => q.id);

      const published = await call('POST', `tests/${testId}/publish`, T_A.token, {});
      expect(published.status).toBe(200);
      expect(published.body.availability).toBe('active');
    });

    it('student A sees the test with no answer keys', async () => {
      const list = await call('GET', `classrooms/${CLASS_A}/tests`, S_A.token);
      expect(list.status).toBe(200);
      expect(list.body.role).toBe('student');
      expect(list.body.tests).toHaveLength(1);
      expect(list.body.tests[0]).toMatchObject({ title: 'Kinematics quiz', canStart: true, myStatus: 'not_started' });
      expect(JSON.stringify(list.body)).not.toMatch(/correctOptionIds|acceptedAnswers|numericAnswer/);
    });

    let attemptId = '';
    it('student starts: questions stay hidden until verification and begin', async () => {
      const start = await call('POST', `tests/${testId}/attempts`, S_A.token);
      expect(start.status).toBe(200);
      attemptId = start.body.attempt.id;
      expect(start.body.attempt.status).toBe('calibrating');
      expect(start.body.questions).toHaveLength(0);
      expect((await call('POST', `attempts/${attemptId}/begin`, S_A.token)).status).toBe(409); // consent first
      expect((await call('POST', `attempts/${attemptId}/consent`, S_A.token)).status).toBe(200);
      expect((await call('POST', `attempts/${attemptId}/begin`, S_A.token)).status).toBe(409); // identity first
    });

    it('face verification requires a passing liveness report first', async () => {
      const frame = (liveness?: string) => { const f = new FormData(); f.append('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], 'f.jpg', { type: 'image/jpeg' })); if (liveness) f.append('liveness', liveness); return f; };
      (globalThis as any).__faceMode = 'match';
      const missing = await call('POST', `attempts/${attemptId}/identity`, S_A.token, undefined, frame());
      expect(missing.status).toBe(409);
      expect(missing.body.error).toMatch(/liveness/i);
      const failed = await call('POST', `attempts/${attemptId}/identity`, S_A.token, undefined, frame(JSON.stringify({ passed: false, reason: 'timeout', durationMs: 25000, maxYawNegative: -3, maxYawPositive: 4, blinks: 0, frames: 200 })));
      expect(failed.status).toBe(409);
      const forged = await call('POST', `attempts/${attemptId}/identity`, S_A.token, undefined, frame(JSON.stringify({ passed: true, extra: 'x' })));
      expect(forged.status).toBe(409);
    });

    it('face verification rejects a mismatch, then accepts the enrolled student', async () => {
      const jpeg = () => { const f = new FormData(); f.append('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], 'f.jpg', { type: 'image/jpeg' })); f.append('liveness', LIVE); return f; };
      (globalThis as any).__faceMode = 'other';
      const bad = await call('POST', `attempts/${attemptId}/identity`, S_A.token, undefined, jpeg());
      expect(bad.body).toMatchObject({ verified: false, reason: 'mismatch', identityStatus: 'pending' });
      (globalThis as any).__faceMode = 'two';
      expect((await call('POST', `attempts/${attemptId}/identity`, S_A.token, undefined, jpeg())).body.reason).toBe('multiple_faces');
      (globalThis as any).__faceMode = 'match';
      const ok = await call('POST', `attempts/${attemptId}/identity`, S_A.token, undefined, jpeg());
      expect(ok.body).toMatchObject({ verified: true, identityStatus: 'verified' });
      expect(JSON.stringify(ok.body)).not.toMatch(/embedding|descriptor/);
    });

    it('rejects a non-image upload pretending to be a camera frame', async () => {
      const f = new FormData(); f.append('file', new File([new Uint8Array([0x4d, 0x5a, 0, 0])], 'x.jpg', { type: 'image/jpeg' })); f.append('liveness', LIVE);
      expect((await call('POST', `attempts/${attemptId}/identity`, S_A.token, undefined, f)).status).toBe(415);
    });

    it('begins with a server deadline; autosave and resume work', async () => {
      for (const invalid of [{}, { fullscreen: true, visible: false }, { fullscreen: false, visible: true }]) {
        const denied = await call('POST', `attempts/${attemptId}/begin`, S_A.token, invalid);
        expect(denied.status).toBe(409);
        expect(denied.body.error).toMatch(/full screen/i);
        const stillCalibrating = await call('GET', `attempts/${attemptId}`, S_A.token);
        expect(stillCalibrating.body.attempt.status).toBe('calibrating');
        expect(stillCalibrating.body.questions).toHaveLength(0);
      }
      const begun = await call('POST', `attempts/${attemptId}/begin`, S_A.token, { fullscreen: true, visible: true });
      expect(begun.status).toBe(200);
      expect(begun.body.attempt.status).toBe('in_progress');
      const remaining = new Date(begun.body.attempt.expiresAt).getTime() - Date.now();
      expect(remaining).toBeGreaterThan(29 * 60_000);
      expect(begun.body.questions).toHaveLength(4);
      const [q1, q2, q3, q4] = questionIds;
      const optionB = begun.body.questions.find((q: any) => q.id === q1).options.find((o: any) => o.text === 'B').id;
      expect((await call('PUT', `attempts/${attemptId}/answers/${q1}`, S_A.token, { response: { optionIds: [optionB] } })).body.saved).toBe(true);
      expect((await call('PUT', `attempts/${attemptId}/answers/${q2}`, S_A.token, { response: { value: '9.81' }, markedForReview: true })).body.saved).toBe(true);
      // Offline queue replay: a stale revision must not overwrite a newer answer.
      await call('PUT', `attempts/${attemptId}/answers/${q3}`, S_A.token, { response: { text: 'newton' }, revision: 5 });
      expect((await call('PUT', `attempts/${attemptId}/answers/${q3}`, S_A.token, { response: { text: 'Galileo' }, revision: 2 })).body.stale).toBe(true);
      const replay = await call('PUT', `attempts/${attemptId}/answers/${q3}`, S_A.token, { response: { text: 'newton' }, revision: 5 });
      expect(replay.body).toMatchObject({ saved: true, revision: 5 });
      const equalConflict = await call('PUT', `attempts/${attemptId}/answers/${q3}`, S_A.token, { response: { text: 'Galileo' }, revision: 5 });
      expect(equalConflict.body).toMatchObject({ saved: false, stale: true, revision: 5 });
      await Promise.all([
        call('PUT', `attempts/${attemptId}/answers/${q3}`, S_A.token, { response: { text: 'newton' }, revision: 7 }),
        call('PUT', `attempts/${attemptId}/answers/${q3}`, S_A.token, { response: { text: 'Galileo' }, revision: 6 }),
      ]);
      const cloud = await call('GET', `attempts/${attemptId}`, S_A.token);
      expect(cloud.body.answers[q3]).toMatchObject({ revision: 7, response: { text: 'newton' } });
      await call('POST', `attempts/${attemptId}/answers`, S_A.token, { answers: [{ questionId: q4, response: { text: 'An object stays at rest unless acted on.' } }] });
      // Wrong response shape is rejected.
      expect((await call('PUT', `attempts/${attemptId}/answers/${q1}`, S_A.token, { response: { optionIds: ['o1', 'o2'] } })).status).toBe(400);
      // Refresh: the state comes back from the server.
      const resumed = await call('GET', `attempts/${attemptId}`, S_A.token);
      expect(resumed.body.answers[q3].response).toEqual({ text: 'newton' });
      expect(resumed.body.answers[q2].markedForReview).toBe(true);
      // Starting again returns the same open attempt instead of creating a duplicate.
      expect((await call('POST', `tests/${testId}/attempts`, S_A.token)).body.attempt.id).toBe(attemptId);
    });

    it('submits once, grades on the server, and refuses duplicates', async () => {
      const [first, second] = await Promise.all([call('POST', `attempts/${attemptId}/submit`, S_A.token), call('POST', `attempts/${attemptId}/submit`, S_A.token)]);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect(first.body.receipt).toEqual(second.body.receipt);
      expect(first.body.receipt.attemptId).toBe(attemptId);
      expect(first.body.receipt.revisions[questionIds[0]]).toBeGreaterThan(0);
      expect([first.body.alreadySubmitted, second.body.alreadySubmitted].filter(Boolean)).toHaveLength(1);
      const { rows } = await pg.pool.query('select status, score from attempts where id = $1', [attemptId]);
      expect(rows[0].status).toBe('submitted'); // long answer awaits teacher
      expect(rows[0].score).toBe(5); // 2 (mcq) + 2 (numerical within tolerance) + 1 (short)
      expect((await call('PUT', `attempts/${attemptId}/answers/${questionIds[0]}`, S_A.token, { response: { optionIds: [] } })).status).toBe(409);
      expect((await call('POST', `tests/${testId}/attempts`, S_A.token)).status).toBe(409); // attempt limit
    });

    it('results stay hidden until the teacher grades and releases them', async () => {
      expect((await call('GET', `attempts/${attemptId}/result`, S_A.token)).body.resultsReleased).toBe(false);
      const review = await call('GET', `attempts/${attemptId}/review`, T_A.token);
      expect(review.status).toBe(200);
      const essay = review.body.questions.find((q: any) => q.type === 'long_answer');
      expect(essay.answer.needsManualReview).toBe(true);
      expect((await call('POST', `attempts/${attemptId}/grade`, T_A.token, { grades: [{ questionId: essay.id, manualScore: 9 }] })).status).toBe(400); // above max
      const graded = await call('POST', `attempts/${attemptId}/grade`, T_A.token, { grades: [{ questionId: essay.id, manualScore: 2.5, feedback: 'Good' }] });
      expect(graded.body).toMatchObject({ score: 7.5, status: 'evaluated' });
      expect((await call('POST', `tests/${testId}/release-results`, T_A.token, { released: true })).status).toBe(200);
      const result = await call('GET', `attempts/${attemptId}/result`, S_A.token);
      expect(result.body).toMatchObject({ resultsReleased: true, score: 7.5, maxScore: 8 });
      expect(result.body.breakdown).toEqual([]);
      expect(result.body.reviewPending).toBe(true);
      expect((await call('POST', `tests/${testId}/close`, T_A.token)).status).toBe(200);
      const closed = await call('GET', `attempts/${attemptId}/result`, S_A.token);
      expect(closed.body.breakdown[0].correctOptionIds).toBeNull(); // showCorrectAnswers is off
      const results = await call('GET', `tests/${testId}/results`, T_A.token);
      expect(results.body.metrics).toMatchObject({ submitted: 1, average: 93.8 });
    });

    it('locks question edits once students have attempted', async () => {
      expect((await call('PUT', `tests/${testId}/questions`, T_A.token, [mcq('x', 0)])).status).toBe(409);
      expect((await call('POST', `tests/${testId}/unpublish`, T_A.token)).status).toBe(409);
    });
  });

  describe('Scenario B — cross-classroom isolation (IDOR)', () => {
    it('student B cannot list, open or start Classroom A tests', async () => {
      expect((await call('GET', `classrooms/${CLASS_A}/tests`, S_B.token)).status).toBe(404);
      expect((await call('POST', `tests/${testId}/attempts`, S_B.token)).status).toBe(404);
      expect((await call('GET', `tests/${testId}`, S_B.token)).status).toBe(404);
      expect((await call('GET', `tests/${testId}/results`, S_B.token)).status).toBe(404);
    });
    it('student B cannot read or write student A’s attempt by guessing its id', async () => {
      const { rows } = await pg.pool.query('select id from attempts where test_id = $1', [testId]);
      const victim = rows[0].id;
      for (const [m, p] of [['GET', `attempts/${victim}`], ['GET', `attempts/${victim}/result`], ['POST', `attempts/${victim}/submit`], ['POST', `attempts/${victim}/events`]] as const) {
        expect((await call(m, p, S_B.token, m === 'POST' ? { events: [{ type: 'tab_hidden' }] } : undefined)).status).toBe(404);
      }
      expect((await call('PUT', `attempts/${victim}/answers/${questionIds[0]}`, S_B.token, { response: { optionIds: [] } })).status).toBe(404);
    });
    it('a classmate in the same classroom cannot read another student’s attempt', async () => {
      const { rows } = await pg.pool.query('select id from attempts where test_id = $1', [testId]);
      expect((await call('GET', `attempts/${rows[0].id}`, S_A2.token)).status).toBe(404);
    });
    it('teacher B cannot manage or review Classroom A', async () => {
      const { rows } = await pg.pool.query('select id from attempts where test_id = $1', [testId]);
      expect((await call('PATCH', `tests/${testId}`, T_B.token, { title: 'hacked' })).status).toBe(404);
      expect((await call('GET', `attempts/${rows[0].id}/review`, T_B.token)).status).toBe(404);
      expect((await call('POST', `attempts/${rows[0].id}/grade`, T_B.token, { grades: [] })).status).toBe(404);
      expect((await call('POST', `tests/${testId}/duplicate`, T_B.token, { classroomId: CLASS_B })).status).toBe(404);
      expect((await call('POST', `classrooms/${CLASS_A}/tests`, T_B.token, { title: 'x x x', durationMinutes: 5 })).status).toBe(404);
    });
    it('a student cannot use teacher endpoints in their own classroom', async () => {
      expect((await call('POST', `classrooms/${CLASS_A}/tests`, S_A.token, { title: 'mine', durationMinutes: 5 })).status).toBe(403);
      expect((await call('GET', `tests/${testId}`, S_A.token)).status).toBe(403);
    });
    it('teacher A cannot move a test into a classroom they do not own', async () => {
      expect((await call('POST', `tests/${testId}/duplicate`, T_A.token, { classroomId: CLASS_B })).status).toBe(404);
    });
    it('rejects wildcard, unconfirmed and mismatched linked email fallbacks across classrooms', async () => {
      const classroom = 'cccccccc-3333-4333-8333-333333333333';
      const actors = [
        { id: '50000000-0000-4000-8000-000000001001', email: 'a_b@school.test', token: 'synthetic-wildcard-token-001', confirmed: true },
        { id: '50000000-0000-4000-8000-000000001002', email: 'unconfirmed@school.test', token: 'synthetic-unconfirmed-token-001', confirmed: false },
        { id: '50000000-0000-4000-8000-000000001003', email: 'linked@school.test', token: 'synthetic-mismatched-token-001', confirmed: true },
        { id: '50000000-0000-4000-8000-000000001004', email: 'exact_case@school.test', token: 'synthetic-legacy-exact-token-001', confirmed: true },
      ];
      for (const a of actors) pg.users.set(a.token, a);
      await pg.pool.query("INSERT INTO public.classrooms (id,name,code,user_id) VALUES ($1,'Membership fixture','SECT01',$2)", [classroom,T_B.id]);
      await pg.pool.query(`
        INSERT INTO public.students (id,classroom_id,user_id,name,email) VALUES
        ('5a5a5a5a-0000-4000-8000-000000008001',$1,NULL,'Wildcard victim','axb@school.test'),
        ('5a5a5a5a-0000-4000-8000-000000008002',$1,NULL,'Unconfirmed fixture','unconfirmed@school.test'),
        ('5a5a5a5a-0000-4000-8000-000000008003',$1,$2,'Linked fixture','linked@school.test'),
        ('5a5a5a5a-0000-4000-8000-000000008004',$1,NULL,'Exact verified fixture','EXACT_CASE@school.test')`,
        [classroom, S_B.id]);
      for (const denied of actors.slice(0,3)) {
        expect((await call('GET',`classrooms/${classroom}/tests`,denied.token)).status).toBe(404);
        expect((await call('GET','me/tests',denied.token)).body.tests).toEqual([]);
      }
      expect((await call('GET',`classrooms/${classroom}/tests`,actors[3].token)).status).toBe(200);
      expect((await call('GET',`classrooms/${CLASS_A}/tests`,actors[3].token)).status).toBe(404);
    });
    it('legacy email-only enrolment is honoured for the matching account only', async () => {
      // Chen's enrolment has no user_id yet; the verified login email links it.
      const list = await call('GET', `classrooms/${CLASS_A}/tests`, S_A2.token);
      expect(list.status).toBe(200);
      expect(list.body.role).toBe('student');
    });
  });

  describe('Scenario C — proctoring events', () => {
    let attemptId = '';
    it('records browser and vision signals with server-assigned severity and escalates', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, { title: 'Proctored', durationMinutes: 10, security: { requireFullscreen: false, liveProctoring: false, warningEscalationThreshold: 3 } });
      const id = created.body.id;
      await call('PUT', `tests/${id}/questions`, T_A.token, [mcq('q', 0)]);
      await call('POST', `tests/${id}/publish`, T_A.token, {});
      const start = await call('POST', `tests/${id}/attempts`, S_A2.token);
      attemptId = start.body.attempt.id;
      expect(start.body.attempt.status).toBe('in_progress'); // no setup required
      const res = await call('POST', `attempts/${attemptId}/events`, S_A2.token, { events: [
        { type: 'looking_away', confidence: 0.7, boxes: [{ x: 0.2, y: 0.1, width: 0.3, height: 0.4, label: 'face' }] },
        { type: 'tab_hidden' },
        { type: 'fullscreen_exit' },
      ] });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ recorded: 3, warningCount: 3, escalated: true });
      const { rows } = await pg.pool.query('select event_type, severity, bbox from proctoring_events where attempt_id = $1 order by occurred_at', [attemptId]);
      expect(rows.find((r) => r.event_type === 'tab_hidden').severity).toBe('medium');
      expect(rows.find((r) => r.event_type === 'looking_away').bbox[0].label).toBe('face');
      expect(rows.some((r) => r.event_type === 'teacher_alert')).toBe(true);
      // Unknown event types and severities are rejected.
      expect((await call('POST', `attempts/${attemptId}/events`, S_A2.token, { events: [{ type: 'cheating_confirmed' }] })).status).toBe(400);
    });
    it('teacher sees the attempt on the live monitor and can dismiss events', async () => {
      const { rows } = await pg.pool.query('select test_id from attempts where id = $1', [attemptId]);
      const monitor = await call('GET', `tests/${rows[0].test_id}/monitor`, T_A.token);
      expect(monitor.body.attempts[0]).toMatchObject({ escalated: true, warningCount: 3 });
      const review = await call('GET', `attempts/${attemptId}/review`, T_A.token);
      const ev = review.body.proctoring.events.find((e: any) => e.event_type === 'tab_hidden');
      const dismissed = await call('PATCH', `proctoring-events/${ev.id}`, T_A.token, { reviewStatus: 'dismissed', note: 'Approved bathroom break' });
      expect(dismissed.body.integrityScore).toBeGreaterThan(review.body.proctoring.integrityScore ?? 0);
      expect((await call('PATCH', `proctoring-events/${ev.id}`, T_B.token, { reviewStatus: 'concern' })).status).toBe(404);
      expect((await call('GET', `tests/${rows[0].test_id}/monitor`, S_A2.token)).status).toBe(403);
    });
  });

  describe('Exam reliability', () => {
    async function paper() {
      const draft = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, {
        title: 'Recovery', durationMinutes: 5, security: { requireFullscreen: false },
        config: { releaseResultsImmediately: true, showCorrectAnswers: true, submissionGraceSeconds: 0 },
      });
      const id = draft.body.id;
      const saved = await call('PUT', `tests/${id}/questions`, T_A.token, { version: 0, questions: [mcq('Version one', 0, 3)] });
      expect(saved.body.paperVersion).toBe(1);
      return id;
    }
    async function start(id: string) {
      expect((await call('POST', `tests/${id}/publish`, T_A.token)).status).toBe(200);
      const a = (await call('POST', `tests/${id}/attempts`, S_A.token)).body;
      const q = a.questions[0];
      const path = `attempts/${a.attempt.id}`;
      const saved = await call('PUT', `${path}/answers/${q.id}`, S_A.token, {
        response: { optionIds: [q.options[0].id] }, revision: 4,
      });
      expect(saved.body.saved).toBe(true);
      return { aid: a.attempt.id, path, qid: q.id };
    }
    it('rolls back partial replacements and rejects stale editor versions', async () => {
      const id = await paper();
      const stale = await call('PUT', `tests/${id}/questions`, T_A.token, { version: 0, questions: [mcq('Stale', 0)] });
      expect(stale.status).toBe(409);
      const bad = [{ type: 'coding', prompt: 'Second', options: [], answer_key: {}, marks: 4, negative_marks: 0,
        cases: [{ input: '1', expected_output: '1', position: 0, weight: -1, is_hidden: true }] }];
      await expect(pg.pool.query('select nc_replace_exam_paper($1,$2,1,$3)', [T_A.id,id,JSON.stringify(bad)])).rejects.toMatchObject({ code: '23514' });
      const again = (await call('GET', `tests/${id}`, T_A.token)).body;
      expect(again).toMatchObject({ paperVersion: 1, totalMarks: 3, questions: [{ prompt: 'Version one' }] });
    });
    it('freezes the saved revision, delays details until everyone finishes and blocks reopening after disclosure', async () => {
      const id = await paper();
      const { path, aid, qid } = await start(id);
      const other = (await call('POST', `tests/${id}/attempts`, S_A2.token)).body.attempt;
      const submitted = (await call('POST', path + '/submit', S_A.token)).body;
      expect(submitted.receipt.revisions[qid]).toBe(4);
      expect(submitted.score).toBe(3);
      await expect(pg.pool.query('update attempt_answers set revision=5 where attempt_id=$1', [aid])).rejects.toMatchObject({ code: 'NC002' });
      const read = async () => (await call('GET', path + '/result', S_A.token)).body;
      expect(await read()).toMatchObject({ reviewPending: true, score: 3, breakdown: [] });
      await call('POST', `tests/${id}/close`, T_A.token);
      expect((await read()).breakdown).toEqual([]);
      await call('POST', `attempts/${other.id}/submit`, S_A2.token);
      expect((await read()).breakdown[0].correctOptionIds).toEqual(['o1']);
      expect((await call('POST', `tests/${id}/reopen`, T_A.token)).status).toBe(409);
      expect((await read()).receipt).toEqual(submitted.receipt);
    });
    it('expires an offline attempt, recovers a lost lease and grades it exactly once', async () => {
      const { aid, path, qid } = await start(await paper());
      await pg.pool.query("update attempts set expires_at=now()-interval '30 seconds' where id=$1", [aid]);
      expect((await pg.rpc('nc_expire_exams')).data).toBe(1);
      expect((await pg.rpc('nc_expire_exams')).data).toBe(0);
      const claim = await pg.rpc('nc_claim_exam_grade', { p_id: aid });
      expect(claim.data.grading_tries).toBe(1);
      expect(await processGrade(aid)).toBeNull();
      await pg.pool.query('update attempts set grading_due_at=now() where id=$1', [aid]);
      const counts = await runExamWorker();
      expect(counts.complete).toBeGreaterThanOrEqual(1);
      const result = await call('GET', path + '/result', S_A.token);
      expect(result.body).toMatchObject({ status: 'evaluated', score: 3, receipt: { revisions: { [qid]: 4 } } });
      expect(await processGrade(aid)).toBeNull();
    });
    it('recovers the targeted grading claim when a duplicate briefly locks the submitted row', async () => {
      const { aid, path } = await start(await paper());
      expect((await pg.rpc('nc_submit_exam', { p_id: aid, p_student: S_A.id, p_timeout_only: false })).data).toBe(true);
      const lock = await pg.pool.connect();
      let locked = false;
      const waits: number[] = [];
      try {
        await lock.query('BEGIN');
        locked = true;
        await lock.query('SELECT id FROM public.attempts WHERE id=$1 FOR UPDATE', [aid]);
        expect(await processGradeAfterSubmit(aid, processGrade, async (delay) => {
          waits.push(delay);
          if (locked) {
            await lock.query('COMMIT');
            locked = false;
          }
        })).toBe('complete');
        expect(waits).toEqual([20]);
        const result = await call('GET', path + '/result', S_A.token);
        expect(result.body).toMatchObject({ status: 'evaluated', score: 3 });
        const row = (await pg.pool.query('SELECT grading_tries FROM public.attempts WHERE id=$1', [aid])).rows[0];
        expect(row.grading_tries).toBe(1);
      } finally {
        if (locked) await lock.query('ROLLBACK');
        lock.release();
      }
    });
    it('makes the final save and receipt agree when submission races a save', async () => {
      const { aid, path, qid } = await start(await paper());
      const [save, submit] = await Promise.all([
        call('PUT', path + '/answers/' + qid, S_A.token, { revision: 5, response: { optionIds: ['o2'] } }),
        call('POST', path + '/submit', S_A.token),
      ]);
      expect([200,409]).toContain(save.status);
      const won = save.body.saved === true;
      const frozen = submit.body.receipt.revisions[qid];
      expect(frozen).toBe(won ? 5 : 4);
      expect(submit.body.score).toBe(won ? 0 : 3);
      expect((await pg.pool.query('select revision from attempt_answers where attempt_id=$1', [aid])).rows[0].revision).toBe(frozen);
    });
  });

  it.each([
    ['flag', true, false], ['pause', true, false],
    ['auto_submit', false, false], ['auto_submit', true, true],
  ] as const)('applies fullscreen policy %s only when required (%s)', async (policy, required, shouldEnd) => {
    const security = { requireFullscreen: required, fullscreenExitPolicy: policy };
    const draft = await call('POST','classrooms/'+CLASS_A+'/tests',T_A.token,{
      title:'Fullscreen '+policy, durationMinutes:5, security,
    });
    const path='tests/'+draft.body.id;
    await call('PUT',path+'/questions',T_A.token,[mcq('Screen policy',0,1)]);
    await call('POST',path+'/publish',T_A.token);
    const first=(await call('POST',path+'/attempts',S_A.token)).body;
    const id=first.attempt.id, a='attempts/'+id;
    const event={events:[{type:'fullscreen_exit',eventKey:crypto.randomUUID()}]};
    if(required) {
      expect((await call('POST',a+'/events',S_A.token,{events:[{type:'fullscreen_exit'}]})).body.receipt).toBeUndefined();
    }
    const begun=(await call('POST',a+'/begin',S_A.token,{fullscreen:true,visible:true})).body;
    expect(begun.test.security.fullscreenExitPolicy).toBe(policy);
    const answer=a+'/answers/'+begun.questions[0].id;
    expect((await call('PUT',answer,S_A.token,{revision:1,response:{optionIds:['o1']}})).body.saved).toBe(true);
    expect((await call('POST',a+'/events',S_A.token,{events:[{type:'window_blur'}]})).body.receipt).toBeUndefined();
    const exit=await call('POST',a+'/events',S_A.token,event);
    expect(exit.status).toBe(200);
    const again=await call('POST',a+'/events',S_A.token,event);
    const resumed=(await call('GET',a,S_A.token)).body;
    if(shouldEnd) {
      expect(exit.body).toMatchObject({submitted:true,submissionSource:'fullscreen_exit',status:'auto_submitted',receipt:{attemptId:id,revisions:{[begun.questions[0].id]:1}}});
      expect(resumed.attempt.receipt.id).toBe(exit.body.receipt.id);
      expect(again.status).toBe(409);
      expect((await call('PUT',answer,S_A.token,{revision:2,response:{optionIds:['o2']}})).status).toBe(409);
      expect((await call('POST',a+'/submit',S_A.token)).body.receipt.id).toBe(exit.body.receipt.id);
    } else {
      expect(resumed.attempt.status).toBe('in_progress');
      expect(exit.body.pauseRequired).toBe(policy==='pause');
      expect(again.body.warningCount).toBe(exit.body.warningCount);
      await call('POST',a+'/submit',S_A.token);
    }
  });

  it('keeps exam evidence under appeal and removes expired events without losing the receipt', async () => {
    const draft = await call('POST','classrooms/'+CLASS_A+'/tests',T_A.token,{
      title:'Retention check', durationMinutes:5,
      security:{ requireFullscreen:false, evidenceRetentionDays:1 },
    });
    const path='tests/'+draft.body.id;
    await call('PUT',path+'/questions',T_A.token,[mcq('Retention',0,1)]);
    await call('POST',path+'/publish',T_A.token);
    const exam=(await call('POST',path+'/attempts',S_A.token)).body;
    const id=exam.attempt.id, attempt='attempts/'+id;
    const event={events:[{type:'tab_hidden',eventKey:crypto.randomUUID()}]};
    expect((await call('POST',attempt+'/events',S_A.token,event)).body.warningCount).toBe(1);
    const receipt=(await call('POST',attempt+'/submit',S_A.token)).body.receipt;
    const count=async()=>Number((await pg.pool.query('select count(*) as n from proctoring_events where attempt_id=$1',[id])).rows[0].n);
    await pg.pool.query('select nc_prune_exam_events()');
    expect(await count()).toBe(1);
    await pg.pool.query("update attempts set finished_at=now()-interval '2 days' where id=$1",[id]);
    await pg.pool.query("update proctoring_events set occurred_at=now()-interval '2 days' where attempt_id=$1",[id]);
    await pg.pool.query("insert into assessment_appeals(attempt_id,classroom_id,student_user_id,reason) select id,classroom_id,student_id,'Review requested' from attempts where id=$1",[id]);
    await pg.pool.query('select nc_prune_exam_events()');
    expect(await count()).toBe(1);
    await pg.pool.query("update assessment_appeals set status='accepted' where attempt_id=$1",[id]);
    await pg.pool.query('select nc_prune_exam_events()');
    expect(await count()).toBe(0);
    expect((await call('GET',attempt,S_A.token)).body.attempt.receipt.id).toBe(receipt.id);
  });

  it('keeps a forward-only paper at one server-held position across retries and resume', async () => {
    const draft = await call('POST','classrooms/'+CLASS_A+'/tests',T_A.token,{
      title:'Step test', durationMinutes:5, security:{ requireFullscreen:false },
      config:{ allowBackNavigation:false,releaseResultsImmediately:true },
    });
    const t='tests/'+draft.body.id;
    await call('PUT',t+'/questions',T_A.token,[mcq('First',0,3),mcq('Last',0,3)]);
    expect((await call('POST',t+'/publish',T_A.token)).status).toBe(200);
    const list=(await call('GET','me/tests',S_A.token)).body;
    expect(JSON.stringify(list)).toContain('"browserOnly":true');
    const first=(await call('POST',t+'/attempts',S_A.token)).body;
    expect(first.forward).toEqual({position:0,total:2,previousAnswered:0});
    expect(first.questions).toHaveLength(1);
    const a='attempts/'+first.attempt.id, questionId=first.questions[0].id;
    const answer={response:{optionIds:['o1']},revision:1};
    expect((await call('PUT',a+'/answers/'+questionId,S_A.token,answer)).body.saved).toBe(true);
    const next=(await call('POST',a+'/advance',S_A.token,{questionId})).body;
    expect(next.forward).toEqual({position:1,total:2,previousAnswered:1});
    expect(next.answers).toEqual({});
    expect(next.questions).toHaveLength(1);
    expect(next.questions[0].id).not.toBe(questionId);
    expect((await call('POST',a+'/advance',S_A.token,{questionId})).body.questions).toEqual(next.questions);
    expect((await call('GET',a,S_A.token)).body.questions).toEqual(next.questions);
    expect((await call('PUT',a+'/answers/'+questionId,S_A.token,{...answer,revision:2})).status).toBe(409);
    expect((await call('PUT',a+'/answers/'+next.questions[0].id,S_A.token,answer)).body.saved).toBe(true);
    const final=(await call('POST',a+'/submit',S_A.token)).body;
    expect(final.receipt.revisions).toEqual({[questionId]:1,[next.questions[0].id]:1});
    expect(final.score).toBe(6);
  });

  it('assigns a stable variant, deduplicates signals and transfers a saved attempt with teacher approval', async () => {
    const oldSession = crypto.randomUUID(), newSession = crypto.randomUUID();
    const client = (writer:string, method:string,path:string,body?:unknown)=>call(method,path,S_A.token,body,undefined,writer);
    const draft = await call('POST','classrooms/'+CLASS_A+'/tests',T_A.token,{
      title:'Transferred paper', durationMinutes:5, security:{ requireFullscreen:false, singleDevice:true,watermark:true },
      config:{ variantsPerSlot:2,releaseResultsImmediately:true },
    });
    const t='tests/'+draft.body.id;
    const saved=await call('PUT',t+'/questions',T_A.token,[mcq('A',0,3),mcq('B',0,3)]);
    expect(saved.status).toBe(200);
    const live=await call('POST',t+'/publish',T_A.token);
    expect(live.body.totalMarks).toBe(3);
    expect((await call('POST',t+'/attempts',S_A.token)).status).toBe(409);
    const first=(await client(oldSession,'POST',t+'/attempts')).body;
    expect(first.questions).toHaveLength(1);
    expect(first.attempt.watermark).toMatch(/^[0-9A-F]{8}$/);
    const q=first.questions[0];
    const a='attempts/'+first.attempt.id;
    expect((await client(oldSession,'PUT',a+'/answers/'+q.id,{response:{optionIds:['o1']},revision:1})).body.saved).toBe(true);
    const event={events:[{type:'tab_hidden',eventKey:crypto.randomUUID()}]};
    for(let i=0;i<2;i++)expect((await client(oldSession,'POST',a+'/events',event)).body.warningCount).toBe(1);
    expect((await client(newSession,'GET',a)).status).toBe(409);
    const ticket=await client(newSession,'POST',t+'/transfer');
    const row=(await call('GET',t+'/monitor',T_A.token)).body.attempts[0];
    expect(row.progress.saved).toBe(1);
    expect(row.transfer.slice(0,8).toUpperCase()).toBe(ticket.body.code);
    const move={code:row.transfer,approve:true};
    // Classroom ownership checks intentionally conceal attempts outside the roster.
    expect((await call('POST',a+'/transfer',T_B.token,move)).status).toBe(404);
    expect((await call('POST',a+'/transfer',T_A.token,move)).status).toBe(200);
    expect((await call('POST',a+'/transfer',T_A.token,move)).status).toBe(409);
    expect((await client(oldSession,'POST',a+'/submit')).status).toBe(409);
    const resumed=(await client(newSession,'POST',t+'/attempts')).body;
    expect(resumed.questions[0].id).toBe(q.id);
    expect(resumed.answers[q.id].revision).toBe(1);
    expect((await client(newSession,'POST',a+'/submit')).body).toMatchObject({score:3,maxScore:3});
    expect((await call('GET',a+'/review',T_A.token)).body.questions).toHaveLength(1);
    expect((await call('GET',t+'/similarity/'+q.id,S_A.token)).status).toBe(403);
  });

  describe('Scenario D — coding exam with hidden test cases', () => {
    const sandbox: ExecutionProvider = { name: 'fake-sandbox', execute: async ({ source, stdin }) => {
      // Simulates a correct "double the number" program and a broken one.
      if (source.includes('syntax error')) return { status: 'compile_error', stdout: '', stderr: '', compileOutput: 'line 1: syntax error', exitCode: 1, timeMs: null, memoryKb: null, truncated: false };
      const n = Number(stdin.trim());
      const out = source.includes('wrong') ? String(n) : String(n * 2);
      return { status: 'ok', stdout: `${out}\n`, stderr: '', compileOutput: '', exitCode: 0, timeMs: 3, memoryKb: 900, truncated: false };
    } };
    let codingTest = ''; let codingQ = ''; let attemptId = '';
    it('teacher creates a coding test; publishing requires test cases', async () => {
      __setProviderForTests(sandbox);
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, { title: 'Doubling', durationMinutes: 20, examMode: 'coding', security: { requireFullscreen: false } });
      codingTest = created.body.id;
      expect((await call('PUT', `tests/${codingTest}/questions`, T_A.token, [mcq('only mcq', 0)])).status).toBe(400);
      const saved = await call('PUT', `tests/${codingTest}/questions`, T_A.token, [{ type: 'coding', prompt: 'Print 2n', marks: 10, coding: { languages: ['python', 'cpp'] }, testCases: [
        { input: '2', expectedOutput: '4', isHidden: false, weight: 1 },
        { input: '4568', expectedOutput: '9136', isHidden: true, weight: 3 },
      ] }]);
      codingQ = saved.body.questions[0].id;
      const teacherRun = await call('POST', 'code/run', T_A.token, { contextType: 'teacher_question', contextId: codingTest, questionId: codingQ, language: 'python', source: 'print(int(input())*2)', mode: 'all' });
      expect(teacherRun.body).toMatchObject({ passed: 2, total: 2 });
      expect((await call('POST', `tests/${codingTest}/publish`, T_A.token, {})).status).toBe(200);
    });
    it('student runs samples only; hidden inputs and outputs never reach the browser', async () => {
      attemptId = (await call('POST', `tests/${codingTest}/attempts`, S_A.token)).body.attempt.id;
      const state = await call('GET', `attempts/${attemptId}`, S_A.token);
      expect(JSON.stringify(state.body)).not.toMatch(/"4568"|"9136"/);
      expect(state.body.questions[0].coding.sampleTestCases).toEqual([{ input: '2', expectedOutput: '4' }]);
      const run = await call('POST', 'code/run', S_A.token, { contextType: 'test_attempt', contextId: attemptId, questionId: codingQ, language: 'python', source: 'print(int(input())*2)', mode: 'all' });
      expect(run.body.total).toBe(1); // "all" is downgraded to samples for students
      expect(JSON.stringify(run.body)).not.toMatch(/"4568"|"9136"/);
      expect((await call('POST', 'code/run', S_A.token, { contextType: 'test_attempt', contextId: attemptId, questionId: codingQ, language: 'rust', source: 'fn main(){}' })).status).toBe(400);
      expect((await call('POST', 'code/run', S_B.token, { contextType: 'test_attempt', contextId: attemptId, questionId: codingQ, language: 'python', source: 'x' })).status).toBe(404);
      const custom = await call('POST', 'code/run', S_A.token, { contextType: 'test_attempt', contextId: attemptId, questionId: codingQ, language: 'python', source: 'x', mode: 'custom', stdin: '7' });
      expect(custom.body.run.stdout.trim()).toBe('14');
    });
    it('submission is evaluated against hidden cases with partial credit', async () => {
      await call('PUT', `attempts/${attemptId}/answers/${codingQ}`, S_A.token, { response: { language: 'python', source: 'print(int(input())*2)' } });
      await call('POST', `attempts/${attemptId}/submit`, S_A.token);
      const { rows } = await pg.pool.query('select a.status, a.score, aa.evaluation from attempts a join attempt_answers aa on aa.attempt_id = a.id where a.id = $1', [attemptId]);
      expect(rows[0]).toMatchObject({ status: 'evaluated', score: 10 });
      expect(rows[0].evaluation).toMatchObject({ passed: 2, total: 2 });
    });
    it('keeps a sample-only coding paper in draft regardless of device policy', async () => {
      const draft=await call('POST','classrooms/'+CLASS_A+'/tests',T_A.token,{title:'Practice case',durationMinutes:5});
      const path='tests/'+draft.body.id;
      const q={type:'coding',prompt:'Double the input',marks:1,coding:{languages:['python']},
        testCases:[{input:'1',expectedOutput:'2',isHidden:false}]};
      expect((await call('PUT',path+'/questions',T_A.token,[q])).status).toBe(200);
      expect((await call('POST',path+'/publish',T_A.token)).status).toBe(400);
    });

    it('marks coding answers for review when the sandbox is down', async () => {
      __setProviderForTests(null);
      delete process.env.CODE_RUNNER_PROVIDER;
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, { title: 'Runner down', durationMinutes: 5, security: { requireFullscreen: false } });
      await call('PUT', `tests/${created.body.id}/questions`, T_A.token, [{ type: 'coding', prompt: 'x', marks: 5, coding: { languages: ['python'] }, testCases: [{ input: '1', expectedOutput: '2' }, { input: '2', expectedOutput: '4', isHidden: false }] }]);
      await call('POST', `tests/${created.body.id}/publish`, T_A.token, {});
      const a = (await call('POST', `tests/${created.body.id}/attempts`, S_A.token)).body;
      await call('PUT', `attempts/${a.attempt.id}/answers/${a.questions[0].id}`, S_A.token, { response: { language: 'python', source: 'print(2)' } });
      const run = await call('POST', 'code/run', S_A.token, { contextType: 'test_attempt', contextId: a.attempt.id, questionId: a.questions[0].id, language: 'python', source: 'print(2)' });
      expect(run.status).toBe(503);
      await call('POST', `attempts/${a.attempt.id}/submit`, S_A.token);
      const { rows } = await pg.pool.query('select a.status, aa.needs_manual_review from attempts a join attempt_answers aa on aa.attempt_id = a.id where a.id = $1', [a.attempt.id]);
      expect(rows[0]).toMatchObject({ status: 'submitted', needs_manual_review: true });
      __setProviderForTests(sandbox);
      const id = a.attempt.id;
      const stored = (await pg.pool.query('select grading_due_at,submission_receipt from attempts where id=$1',[id])).rows[0];
      expect(stored.grading_due_at).toBeTruthy();
      await pg.pool.query('update attempts set grading_due_at=now() where id=$1',[id]);
      expect(await processGrade(id)).toBe('complete');
      const recovered = (await pg.pool.query('select status, score, submission_receipt, grading_due_at from attempts where id=$1',[id])).rows[0];
      expect(recovered).toMatchObject({ status: 'evaluated', score: 5, submission_receipt: stored.submission_receipt, grading_due_at: null });
    });
  });

  describe('Scenario E — assignments', () => {
    let assignmentId = '';
    it('teacher creates and publishes an assignment for Classroom A', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/assignments`, T_A.token, { title: 'Lab report 1', assignmentType: 'mixed', dueAt: new Date(Date.now() + 86_400_000).toISOString(), totalMarks: 20, acceptedFileTypes: ['pdf', 'txt'], maxFiles: 2, coding: { languages: ['python'] }, testCases: [{ input: '3', expectedOutput: '6', isHidden: true }, { input: '1', expectedOutput: '2', isHidden: false }] });
      expect(created.status).toBe(200);
      assignmentId = created.body.id;
      expect((await call('GET', `classrooms/${CLASS_A}/assignments`, S_A.token)).body.assignments).toHaveLength(0); // still a draft
      expect((await call('POST', `assignments/${assignmentId}/publish`, T_A.token)).status).toBe(200);
    });
    it('student A sees it without hidden cases; student B cannot', async () => {
      const list = await call('GET', `classrooms/${CLASS_A}/assignments`, S_A.token);
      expect(list.body.assignments[0]).toMatchObject({ title: 'Lab report 1', myStatus: 'not_started' });
      const detail = await call('GET', `assignments/${assignmentId}`, S_A.token);
      expect(detail.body.testCases).toHaveLength(1);
      expect(JSON.stringify(detail.body)).not.toContain('"6"');
      expect((await call('GET', `assignments/${assignmentId}`, S_B.token)).status).toBe(404);
      expect((await call('GET', `classrooms/${CLASS_A}/assignments`, S_B.token)).status).toBe(404);
      expect((await call('PUT', `assignments/${assignmentId}/my-submission`, S_B.token, { textResponse: 'x' })).status).toBe(404);
    });
    it('student saves a draft, uploads a validated file and submits once', async () => {
      expect((await call('PUT', `assignments/${assignmentId}/my-submission`, S_A.token, { textResponse: 'My findings', code: { language: 'python', source: 'print(int(input())*2)' } })).status).toBe(200);
      const bad = new FormData(); bad.append('file', new File([new Uint8Array([0x4d, 0x5a])], 'virus.pdf', { type: 'application/pdf' }));
      expect((await call('POST', `assignments/${assignmentId}/my-submission/files`, S_A.token, undefined, bad)).status).toBe(415);
      const good = new FormData(); good.append('file', new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], 'report.pdf', { type: 'application/pdf' }));
      const up = await call('POST', `assignments/${assignmentId}/my-submission/files`, S_A.token, undefined, good);
      expect(up.status).toBe(200);
      expect(JSON.stringify(up.body)).not.toContain('classrooms/'); // storage path never exposed
      const [a, b] = await Promise.all([call('POST', `assignments/${assignmentId}/my-submission/submit`, S_A.token), call('POST', `assignments/${assignmentId}/my-submission/submit`, S_A.token)]);
      expect([a.body.alreadySubmitted, b.body.alreadySubmitted].filter(Boolean)).toHaveLength(1);
      expect(a.body.submission.status).toBe('submitted');
      expect(a.body.submission.finalScore).toBeUndefined(); // no marks before return
    });
    it('teacher reviews code against hidden cases, grades and returns', async () => {
      const subs = await call('GET', `assignments/${assignmentId}/submissions`, T_A.token);
      const row = subs.body.students.find((s: any) => s.student.name === 'Asha');
      expect(row.submission.files).toHaveLength(1);
      const evalRes = await call('POST', `submissions/${row.submission.id}/evaluate-code`, T_A.token);
      expect(evalRes.body).toMatchObject({ passed: 2, total: 2, suggestedScore: 20 });
      expect((await call('POST', `submissions/${row.submission.id}/grade`, T_B.token, { score: 1 })).status).toBe(404);
      expect((await call('POST', `submissions/${row.submission.id}/grade`, T_A.token, { score: 25 })).status).toBe(400);
      expect((await call('POST', `submissions/${row.submission.id}/grade`, T_A.token, { score: 18, feedback: 'Well done' })).status).toBe(200);
      const mine = await call('GET', `assignments/${assignmentId}/my-submission`, S_A.token);
      expect(mine.body.submission).toMatchObject({ status: 'returned', finalScore: 18, feedback: 'Well done' });
      expect((await call('GET', `submissions/${row.submission.id}`, S_A.token)).status).toBe(403);
    });
    it('validates merged assignment PATCH dates and required coding languages', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/assignments`, T_A.token, {
        title: 'Assignment validation', assignmentType: 'text',
        availableFrom: new Date(Date.now() + 86_400_000).toISOString(),
        dueAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      });
      const id = created.body.id;
      expect(created.status).toBe(200);
      expect((await call('PATCH', `assignments/${id}`, T_A.token, { dueAt: new Date().toISOString() })).status).toBe(400);
      expect((await call('PATCH', `assignments/${id}`, T_A.token, { assignmentType: 'coding' })).status).toBe(400);
      const unchanged = (await call('GET', `assignments/${id}`, T_A.token)).body;
      expect(unchanged.assignmentType).toBe('text');
      expect(unchanged.dueAt).toBe(created.body.dueAt);
    });

    // Interleave a real synthetic database operation after read/validation,
    // immediately before the outer UPDATE reaches the DB. This makes the
    // stale-row race deterministic without timers or production requests.
    function beforeSubmissionWrite(matches: (patch: any) => boolean, action: () => Promise<void>) {
      let fired = false;
      const originalFrom = pg.from.bind(pg);
      return vi.spyOn(pg, 'from').mockImplementation((table) => {
        const builder = originalFrom(table);
        if (table !== 'assignment_submissions') return builder;
        const originalUpdate = builder.update.bind(builder);
        builder.update = (patch: any) => {
          if (!fired && matches(patch)) {
            const execute = builder.execute.bind(builder);
            builder.execute = async () => {
              fired = true;
              await action();
              return execute();
            };
          }
          return originalUpdate(patch);
        };
        return builder;
      });
    }

    async function textDraft() {
      const created = await call('POST', `classrooms/${CLASS_A}/assignments`, T_A.token, { title: 'Assignment race', assignmentType: 'text' });
      expect(created.status).toBe(200);
      const id = created.body.id;
      expect((await call('POST', `assignments/${id}/publish`, T_A.token)).status).toBe(200);
      const path = `assignments/${id}/my-submission`;
      expect((await call('PUT', path, S_A.token, { textResponse: 'original' })).status).toBe(200);
      return path;
    }

    it('rejects a stale draft save that races final submission', async () => {
      const path = await textDraft();
      const spy = beforeSubmissionWrite(patch => patch.text_response === 'stale', async () => {
        expect((await call('POST', path + '/submit', S_A.token)).status).toBe(200);
      });
      try {
        expect((await call('PUT', path, S_A.token, { textResponse: 'stale' })).status).toBe(409);
      } finally { spy.mockRestore(); }
      const mine = (await call('GET', path, S_A.token)).body.submission;
      expect(mine).toMatchObject({ status: 'submitted', textResponse: 'original', revision: 1 });
      expect((await call('PUT', path, S_A.token, { textResponse: 'after submit' })).status).toBe(409);
    });

    it('refuses to submit a stale revision while preserving the winning draft', async () => {
      const path = await textDraft();
      const spy = beforeSubmissionWrite(patch => patch.status === 'submitted', async () => {
        expect((await call('PUT', path, S_A.token, { textResponse: 'newer' })).status).toBe(200);
      });
      try {
        expect((await call('POST', path + '/submit', S_A.token)).status).toBe(409);
      } finally { spy.mockRestore(); }
      expect((await call('GET', path, S_A.token)).body.submission).toMatchObject({ status: 'draft', textResponse: 'newer' });
      expect((await call('POST', path + '/submit', S_A.token)).body.submission).toMatchObject({ status: 'submitted', textResponse: 'newer' });
    });

    it('rejects a stale grade when the student reopens first', async () => {
      const path = await textDraft();
      const submit = await call('POST', path + '/submit', S_A.token);
      const sid = submit.body.submission.id;
      const spy = beforeSubmissionWrite(patch => patch.score === 2, async () => {
        expect((await call('POST', path + '/reopen', S_A.token)).status).toBe(200);
      });
      try {
        expect((await call('POST', `submissions/${sid}/grade`, T_A.token, { score: 2 })).status).toBe(409);
      } finally { spy.mockRestore(); }
      expect((await call('GET', path, S_A.token)).body.submission.status).toBe('draft');
    });


    it('late submissions follow the late policy', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/assignments`, T_A.token, { title: 'Overdue essay', assignmentType: 'text', dueAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), latePolicy: { allowLate: false } });
      await call('POST', `assignments/${created.body.id}/publish`, T_A.token);
      expect((await call('PUT', `assignments/${created.body.id}/my-submission`, S_A.token, { textResponse: 'late' })).status).toBe(409);
      await call('PATCH', `assignments/${created.body.id}`, T_A.token, { latePolicy: { allowLate: true, penaltyPercentPerDay: 10, maxLateDays: 3 } });
      await call('PUT', `assignments/${created.body.id}/my-submission`, S_A.token, { textResponse: 'late but allowed' });
      const sub = await call('POST', `assignments/${created.body.id}/my-submission/submit`, S_A.token);
      expect(sub.body.submission).toMatchObject({ status: 'late', isLate: true, lateDays: 1 });
    });
  });

  describe('Scenario F — recovery and reliability', () => {
    it('auto-submits an expired attempt on the next request, keeping saved answers', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, { title: 'Timed', durationMinutes: 1, config: { submissionGraceSeconds: 0 }, security: { requireFullscreen: false } });
      await call('PUT', `tests/${created.body.id}/questions`, T_A.token, [mcq('q', 0, 3)]);
      await call('POST', `tests/${created.body.id}/publish`, T_A.token, {});
      const a = (await call('POST', `tests/${created.body.id}/attempts`, S_A.token)).body;
      const opt = a.questions[0].options.find((o: any) => o.text === 'A').id;
      await call('PUT', `attempts/${a.attempt.id}/answers/${a.questions[0].id}`, S_A.token, { response: { optionIds: [opt] } });
      // Simulate the clock running out while the browser was offline.
      await pg.pool.query("update attempts set expires_at = now() - interval '5 seconds' where id = $1", [a.attempt.id]);
      const late = await call('PUT', `attempts/${a.attempt.id}/answers/${a.questions[0].id}`, S_A.token, { response: { optionIds: [] } });
      expect(late.status).toBe(409);
      const hb = await call('POST', `attempts/${a.attempt.id}/heartbeat`, S_A.token, { cameraStatus: 'not_required' });
      expect(['auto_submitted', 'evaluated']).toContain(hb.body.status);
      const { rows } = await pg.pool.query('select status, score, submission_source from attempts where id = $1', [a.attempt.id]);
      expect(rows[0]).toMatchObject({ status: 'evaluated', score: 3, submission_source: 'timeout' });
    });
    it('uses the server deadline when classifying a late explicit submit', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, { title: 'Late explicit submit', durationMinutes: 1, config: { submissionGraceSeconds: 20 }, security: { requireFullscreen: false } });
      await call('PUT', `tests/${created.body.id}/questions`, T_A.token, [mcq('q', 0, 3)]);
      await call('POST', `tests/${created.body.id}/publish`, T_A.token, {});
      const a = (await call('POST', `tests/${created.body.id}/attempts`, S_A.token)).body;
      const q = a.questions[0];
      await call('PUT', `attempts/${a.attempt.id}/answers/${q.id}`, S_A.token, { response: { optionIds: [q.options.find((o: any) => o.text === 'A').id] } });
      await pg.pool.query("update attempts set expires_at = now() - interval '1 second' where id = $1", [a.attempt.id]);
      const submitted = await call('POST', `attempts/${a.attempt.id}/submit`, S_A.token, { source: 'student' });
      expect(submitted.status).toBe(200);
      const { rows } = await pg.pool.query('select score, submission_source from attempts where id = $1', [a.attempt.id]);
      expect(rows[0]).toMatchObject({ score: 3, submission_source: 'timeout' });
    });
    it('refuses attempts before a scheduled start and after a window closes', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, { title: 'Later', durationMinutes: 5 });
      await call('PUT', `tests/${created.body.id}/questions`, T_A.token, [mcq('q', 0)]);
      await call('POST', `tests/${created.body.id}/publish`, T_A.token, { scheduledStart: new Date(Date.now() + 3_600_000).toISOString(), scheduledEnd: new Date(Date.now() + 7_200_000).toISOString() });
      const res = await call('POST', `tests/${created.body.id}/attempts`, S_A.token);
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/not opened/);
      await call('POST', `tests/${created.body.id}/close`, T_A.token);
      expect((await call('POST', `tests/${created.body.id}/attempts`, S_A.token)).status).toBe(409);
    });
    it('falls back to manual review when the face service is down (warn policy)', async () => {
      const created = await call('POST', `classrooms/${CLASS_A}/tests`, T_A.token, { title: 'Face down', durationMinutes: 5, security: { requireIdentityVerification: true, proctoringFailurePolicy: 'warn' } });
      await call('PUT', `tests/${created.body.id}/questions`, T_A.token, [mcq('q', 0)]);
      await call('POST', `tests/${created.body.id}/publish`, T_A.token, {});
      const a = (await call('POST', `tests/${created.body.id}/attempts`, S_A.token)).body;
      await call('POST', `attempts/${a.attempt.id}/consent`, S_A.token);
      const saved = process.env.AI_SERVICE_URL; delete process.env.AI_SERVICE_URL;
      const f = new FormData(); f.append('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'f.jpg', { type: 'image/jpeg' }));
      // A device that cannot run the liveness model reports "unavailable": allowed, but recorded for the teacher.
      f.append('liveness', JSON.stringify({ passed: false, reason: 'unavailable', durationMs: 0, maxYawNegative: 0, maxYawPositive: 0, blinks: 0, frames: 0 }));
      const res = await call('POST', `attempts/${a.attempt.id}/identity`, S_A.token, undefined, f);
      process.env.AI_SERVICE_URL = saved;
      expect(res.body).toMatchObject({ verified: false, reason: 'service_unavailable', identityStatus: 'manual_review', canProceed: true });
      const ev = await pg.pool.query("select event_type from proctoring_events where attempt_id = $1 order by occurred_at", [a.attempt.id]);
      expect(ev.rows.map((r: any) => r.event_type)).toContain('liveness_unavailable');
      expect((await call('POST', `attempts/${a.attempt.id}/begin`, S_A.token, { fullscreen: true, visible: true })).body.attempt.status).toBe('in_progress');
    });
    it('rejects malformed ids and oversized bodies safely', async () => {
      expect((await call('GET', 'tests/not-a-uuid', T_A.token)).status).toBe(400);
      expect((await call('GET', 'tests/00000000-0000-4000-8000-000000000000', T_A.token)).status).toBe(404);
      expect((await call('PUT', `tests/${testId}/questions`, T_A.token, Array.from({ length: 400 }, () => mcq('x'.repeat(5000), 0)))).status).toBe(413);
      expect((await call('DELETE', 'code/languages', T_A.token)).status).toBe(405);
    });
    it('records audit logs for teacher and student actions', async () => {
      const { rows } = await pg.pool.query("select action from assessment_audit_logs where entity_id = $1 order by created_at", [testId]);
      expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['create', 'questions.replace', 'publish', 'results.release']));
    });
  });

  describe('Scenario G — tests imported from the retired portal (production-shaped seed)', () => {
    const LT = { id: 'a0000000-0000-4000-8000-000000000001', email: 'legacy.teacher@example.test', token: 'token-legacy-teacher-01234' };
    const LS = { id: 'a0000000-0000-4000-8000-000000000002', email: 'legacy.student@example.test', token: 'token-legacy-student-01234' };
    const LO = { id: 'a0000000-0000-4000-8000-000000000004', email: 'other.student@example.test', token: 'token-legacy-other-0123456' };
    const PHYS = 'c0000000-0000-4000-8000-000000000001';
    const CHEM = 'c0000000-0000-4000-8000-000000000002';
    beforeAll(() => { for (const u of [LT, LS, LO]) pg.users.set(u.token, { id: u.id, email: u.email }); });

    it('teacher sees imported tests in the right classrooms with totals from the questions', async () => {
      const phys = await call('GET', `classrooms/${PHYS}/tests`, LT.token);
      expect(phys.status).toBe(200);
      const byTitle = new Map(phys.body.tests.map((t: any) => [t.title, t]));
      const proctored: any = byTitle.get('Portal proctored test');
      expect(proctored).toMatchObject({ status: 'published', totalMarks: 4, passingMarks: 1.6, questionCount: 3, durationMinutes: 60, availability: 'ended' });
      expect(proctored.security).toMatchObject({ requireIdentityVerification: true, requireCamera: true, requireFullscreen: true, liveProctoring: true, blockClipboard: true });
      expect(proctored.config).toMatchObject({ attemptLimit: 1, shuffleQuestions: true, negativeMarking: true, showCorrectAnswers: true });
      expect(byTitle.get('Portal draft quiz')).toMatchObject({ status: 'draft', totalMarks: 1, scheduledEnd: null });
      const chem = await call('GET', `classrooms/${CHEM}/tests`, LT.token);
      // A portal test without a classroom lands as a draft in the teacher's newest classroom.
      expect(chem.body.tests.map((t: any) => `${t.title}:${t.status}:${t.resultsReleased}`)).toEqual(['Portal live test:draft:false']);
    });

    it('answer keys survive the import for the teacher', async () => {
      const list = await call('GET', `classrooms/${PHYS}/tests`, LT.token);
      const id = list.body.tests.find((t: any) => t.title === 'Portal proctored test').id;
      const full = await call('GET', `tests/${id}`, LT.token);
      expect(full.status).toBe(200);
      expect(full.body.questions.map((q: any) => q.options.find((o: any) => o.isCorrect)?.text)).toEqual(['Newton', '3e8 m/s', '9.8 m/s2']);
      expect(full.body.questions[1].negativeMarks).toBe(0.25);
    });

    it('students see the published import without answers; drafts and other classrooms stay hidden', async () => {
      const mine = await call('GET', 'me/tests', LS.token);
      expect(mine.status).toBe(200);
      expect(mine.body.tests.map((t: any) => t.title)).toEqual(['Portal proctored test']);
      expect(JSON.stringify(mine.body)).not.toMatch(/isCorrect|answer_key|correctOptionIds/);
      const other = await call('GET', 'me/tests', LO.token);
      expect(other.body.tests).toEqual([]);
      expect((await call('GET', `classrooms/${PHYS}/tests`, LO.token)).status).toBe(404);
    });

    it('the teacher can reopen the imported draft in a new window and students can then take it', async () => {
      const list = await call('GET', `classrooms/${PHYS}/tests`, LT.token);
      const draft = list.body.tests.find((t: any) => t.title === 'Portal draft quiz');
      const start = new Date(Date.now() - 60_000).toISOString();
      const end = new Date(Date.now() + 3_600_000).toISOString();
      const pub = await call('POST', `tests/${draft.id}/publish`, LT.token, { scheduledStart: start, scheduledEnd: end });
      expect(pub.status).toBe(200);
      const begin = await call('POST', `tests/${draft.id}/attempts`, LS.token);
      expect(begin.status).toBe(200);
      expect(['calibrating', 'in_progress']).toContain(begin.body.attempt.status);
    });
  });

  it('maintenance blocks new starts and authoring while preserving timed submissions', async () => {
    const make = async (title: string) => {
      const draft=await call('POST','classrooms/'+CLASS_A+'/tests',T_A.token,{title,durationMinutes:5,security:{requireFullscreen:false}});
      expect(draft.status).toBe(200);
      const path='tests/'+draft.body.id;
      expect((await call('PUT',path+'/questions',T_A.token,[mcq('Maintenance fixture',0,1)])).status).toBe(200);
      expect((await call('POST',path+'/publish',T_A.token)).status).toBe(200);
      return path;
    };
    const running=await make('Maintenance running fixture'),fresh=await make('Maintenance new fixture');
    const start=await call('POST',running+'/attempts',S_A.token);
    expect(start.status).toBe(200);
    const id=start.body.attempt.id;
    const prior=process.env.NEUROCLASS_EXAM_MAINTENANCE_UNTIL;
    process.env.NEUROCLASS_EXAM_MAINTENANCE_UNTIL=new Date(Date.now()+300000).toISOString();
    try {
      expect((await call('POST',fresh+'/attempts',S_A.token)).status).toBe(503);
      expect((await call('POST','classrooms/'+CLASS_A+'/tests',T_A.token,{title:'Blocked',durationMinutes:5})).status).toBe(503);
      const resumed=await call('POST',running+'/attempts',S_A.token);
      expect(resumed.status).toBe(200);
      expect(resumed.body.attempt.id).toBe(id);
      expect((await call('POST','attempts/'+id+'/submit',S_A.token)).status).toBe(200);
    } finally {
      if(prior===undefined)delete process.env.NEUROCLASS_EXAM_MAINTENANCE_UNTIL;
      else process.env.NEUROCLASS_EXAM_MAINTENANCE_UNTIL=prior;
    }
    expect((await call('POST',fresh+'/attempts',S_A.token)).status).toBe(200);
  });
});
