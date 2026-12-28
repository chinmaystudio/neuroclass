import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { getUser, generateContent, from, generateTest, generateAssignment, answerClassroomQuestion } = vi.hoisted(() => ({
  getUser: vi.fn(), generateContent: vi.fn(), from: vi.fn(),
  generateTest: vi.fn(), generateAssignment: vi.fn(), answerClassroomQuestion: vi.fn(),
}));
vi.mock('../../database/supabase', () => ({ supabase: { auth: { getUser }, from } }));
vi.mock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent }; } }));
vi.mock('../../services/aiGenerationService', () => ({ aiGenerationService: { generateTest, generateAssignment, answerClassroomQuestion } }));
import { __setDbForTests } from '../../modules/core/http';
import * as analyze from '../../app/api/analyze-question-paper/route';
import * as assignment from '../../app/api/evaluate/assignment/route';
import * as evaluate from '../../app/api/evaluate/test-paper/route';
import { handleAiRequest } from '../../services/aiApp';

let uidCounter = 0;
let role: string;
let quota: { data: boolean | null; error: unknown };
let uid: string;
const ORIGIN = 'https://neuroclass.pages.dev';
const headers = { Authorization: 'Bearer synthetic-auth-credential-000000', Origin: ORIGIN, 'Content-Type': 'application/json' };
const paper = {
  title: 'Fixture', subject: 'Math', totalMarks: 999,
  questions: [{ questionNumber: 'Q1', questionText: 'Question', maxMarks: 10, expectedAnswerSummary: 'Answer' }],
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('GEMINI_API_KEY', 'mock-only-not-a-real-key');
  uid = '00000000-0000-4000-8000-' + String(1000 + uidCounter++).padStart(12, '0');
  role = 'teacher';
  quota = { data: true, error: null };
  getUser.mockResolvedValue({ data: { user: { id: uid, email: 'teacher@example.invalid', email_confirmed_at: 'fixture' } }, error: null });
  from.mockImplementation(() => { throw new Error('Unexpected fixture DB query'); });
  __setDbForTests({
    from: () => ({
      select() { return this; }, eq() { return this; },
      async maybeSingle() { return { data: { role }, error: null }; },
    }),
    rpc: async () => quota,
  } as any);
});
afterEach(() => { __setDbForTests(null); vi.unstubAllEnvs(); });

function nextRequest(body: unknown, origin = ORIGIN, other: Record<string,string> = {}) {
  return new NextRequest('https://fixture.invalid', { method: 'POST', headers: { ...headers, Origin: origin, ...other }, body: JSON.stringify(body) });
}
function hono(path: string, body: unknown) {
  return handleAiRequest(new Request('https://fixture.invalid' + path, { method: 'POST', headers, body: JSON.stringify(body) }));
}

describe('legacy teacher AI endpoints', () => {
  it.each([analyze, assignment, evaluate])('403 before model call for students, with CORS', async (route) => {
    role = 'student';
    const r = await route.POST(nextRequest({}));
    expect(r.status).toBe(403);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(r.headers.get('Cache-Control')).toContain('no-store');
    expect(generateContent).not.toHaveBeenCalled();
  });
  it.each([analyze, assignment, evaluate])('auth, rate limit and browser preflight stay consistent', async (route) => {
    getUser.mockResolvedValueOnce({ data: { user: null }, error: {} });
    const unauthed = await route.POST(nextRequest({}));
    expect(unauthed.status).toBe(401);
    expect(unauthed.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    quota = { data: false, error: null };
    const limited = await route.POST(nextRequest({}));
    expect(limited.status).toBe(429);
    quota = { data: null, error: { message: 'PRIVATE_QUOTA' } };
    const down = await route.POST(nextRequest({}));
    expect(down.status).toBe(503);
    expect(await down.text()).not.toContain('PRIVATE_QUOTA');
    expect((await route.OPTIONS(new NextRequest('https://fixture.invalid', { method: 'OPTIONS', headers: { Origin: ORIGIN } }))).headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(generateContent).not.toHaveBeenCalled();
  });
  it('rejects declared oversized bodies, malformed objects, and untrusted origins', async () => {
    expect((await analyze.POST(nextRequest({}, ORIGIN, { 'Content-Length': '9000000' }))).status).toBe(413);
    expect((await analyze.POST(nextRequest([]))).status).toBe(400);
    const r = await analyze.POST(nextRequest({}, 'https://unrelated.invalid'));
    expect(r.headers.has('Access-Control-Allow-Origin')).toBe(false);
    expect(generateContent).not.toHaveBeenCalled();
  });
  it('normalizes paper schema and recomputes totals from validated questions', async () => {
    generateContent.mockResolvedValueOnce({ candidates: [{ finishReason: 'STOP' }], text: JSON.stringify({ title: 'Fixture', totalMarks: 999, questions: [{ number: 'Q1', text: 'Add 1+1', marks: 5, expectedAnswer: '2' }] }) });
    const result = await analyze.POST(nextRequest({ questionPaper: 'fixture question', subject: 'Math' }));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ totalMarks: 5, subject: 'Math', questions: [{ questionNumber: 'Q1', maxMarks: 5 }] });
    expect(result.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const config = generateContent.mock.calls[0][0].config;
    expect(config.safetySettings).toHaveLength(4);
    expect(config.safetySettings.every((s: any) => s.threshold === 'BLOCK_MEDIUM_AND_ABOVE')).toBe(true);
  });
  it('does not trust fabricated marks, totals, labels or plagiarism claims', async () => {
    generateContent.mockResolvedValueOnce({ candidates: [{ finishReason: 'STOP' }], text: JSON.stringify({
      criteriaScores: [{ name: 'Content', maxMarks: 999, scoreObtained: 4 }], finalGrade: 'A', plagiarismScore: 0,
    }) });
    const r = await assignment.POST(nextRequest({ studentSubmission: 'fixture', studentName: 'PRIVATE_STUDENT', rubric: [{ name: 'Content', maxMarks: 5 }] }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ finalGrade: 'Review required', totalScore: 4, plagiarismScore: null, criteriaScores: [{ maxMarks: 5 }] });
    expect(JSON.stringify(generateContent.mock.calls)).not.toContain('PRIVATE_STUDENT');
    generateContent.mockResolvedValueOnce({ candidates: [{ finishReason: 'STOP' }], text: JSON.stringify({ totalMarksObtained: 999, totalMarksPossible: 999, grade: 'A', questionEvaluations: [{ questionNumber: 'Q1', marksAwarded: 3, marksAllocated: 77 }] }) });
    const result = await evaluate.POST(nextRequest({ analyzedQuestionPaper: paper, studentAnswerSheet: 'fixture' }));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ totalMarksObtained: 3, totalMarksPossible: 10, percentage: 30, grade: 'Review required', questionEvaluations: [{ marksAllocated: 10, marksAwarded: 3 }] });
  });
  it('returns a generic 422 for blocked content without reading or exposing provider output', async () => {
    generateContent.mockResolvedValueOnce({promptFeedback:{blockReason:'SAFETY'}, get text(){throw new Error('PRIVATE_PROVIDER_TEXT');}});
    const r=await analyze.POST(nextRequest({questionPaper:'fixture',subject:'Math'}));
    expect(r.status).toBe(422);
    const json=await r.json();
    expect(json.code).toBe('ai_content_blocked');
    expect(JSON.stringify(json)).not.toContain('PRIVATE_PROVIDER_TEXT');
    expect(r.headers.get('Cache-Control')).toContain('no-store');
  });
  it('fails without saving invalid AI scores and does not expose provider exceptions', async () => {
    generateContent.mockResolvedValueOnce({ candidates: [{ finishReason: 'STOP' }], text: JSON.stringify({ questionEvaluations: [{ questionNumber: 'Q1', marksAwarded: 88 }] }) });
    expect((await evaluate.POST(nextRequest({ analyzedQuestionPaper: paper, studentAnswerSheet: 'fixture' }))).status).toBe(502);
    generateContent.mockRejectedValueOnce(new Error('PRIVATE_PROMPT_FIXTURE'));
    const r = await analyze.POST(nextRequest({ questionPaper: 'fixture' }));
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain('PRIVATE_PROMPT_FIXTURE');
  });
});

describe('AI generation and classroom tutor entrypoint', () => {
  it('requires teacher for test generation and a functioning quota for valid teachers', async () => {
    role = 'student';
    const unauthorized = await hono('/api/ai/generate-test', {});
    expect(unauthorized.status).toBe(403);
    expect(unauthorized.headers.get('Cache-Control')).toContain('no-store');
    role = 'teacher';
    quota = { data: null, error: {} };
    expect((await hono('/api/ai/generate-test', {})).status).toBe(503);
    quota = { data: false, error: null };
    expect((await hono('/api/ai/generate-assignment', {})).status).toBe(429);
    expect(generateTest).not.toHaveBeenCalled();
    expect(generateAssignment).not.toHaveBeenCalled();
  });
  it('bounds bodies and protects classroom materials from mismatched legacy email', async () => {
    const large = await hono('/api/ai/generate-test', { filler: 'é'.repeat(40_000) });
    expect(large.status).toBe(413);
    const filters: any[] = [];
    let lookups = 0;
    from.mockImplementation((table: string) => {
      expect(table).toBe('students');
      const chain = {
        select() { return chain; }, eq(...args: unknown[]) { filters.push(args); return chain; },
        ilike(...args: unknown[]) { filters.push(args); return chain; },
        is(...args: unknown[]) { filters.push(args); return chain; },
        limit() { return chain; },
        async maybeSingle() {
          lookups++;
          return { data: lookups === 1 ? null : { id: 'enrollment', email: 'other@example.invalid', user_id: 'other-account' }, error: null };
        },
      };
      return chain;
    });
    const denied = await hono('/api/ai/classroom-answer', { classroomId: 'class-fixture', question: 'fixture question' });
    expect(denied.status).toBe(403);
    expect(filters).toContainEqual(['user_id', null]);
    expect(lookups).toBe(2);
    expect(answerClassroomQuestion).not.toHaveBeenCalled();
  });
});