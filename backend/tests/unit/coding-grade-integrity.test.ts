import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setDbForTests } from '../../modules/core/http';
import { __setProviderForTests, type ExecutionProvider, type ExecutionResult } from '../../modules/coding/executor';
import { evaluateAttemptCoding } from '../../modules/coding/service';
import { readConfig, type QuestionRow } from '../../modules/assessments/domain';
import { recomputeAttempt, testResults } from '../../modules/assessments/teacher';
import type { TestRow } from '../../modules/assessments/repo';
import type { AuthedUser } from '../../modules/core/http';

type Row = Record<string, any>;
const question = { id: 'question', test_id: 'test', position: 0, type: 'coding', prompt: 'Echo', marks: 10, coding: { languages: ['python'], timeLimitMs: 1000, memoryLimitMb: 64 } } as QuestionRow;
const test = { id: 'test', classroom_id: 'class', title: 'Coding', status: 'closed', total_marks: 10, passing_marks: 5, config: {}, security: {}, results_released: false } as TestRow;
const user = { id: 'teacher', email: null, user: {} } as AuthedUser;
const cases = [
  { id: 'case1', question_id: question.id, input: '1', expected_output: '1', is_hidden: false, weight: 1 },
  { id: 'case2', question_id: question.id, input: '2', expected_output: '2', is_hidden: true, weight: 3 },
];
const answer = (fields: Row = {}) => ({
  id: 'answer', attempt_id: 'attempt', question_id: question.id,
  response: { language: 'python', source: 'print(input())' },
  manual_score: null, auto_score: null, awarded_marks: null, needs_manual_review: false,
  feedback: null, evaluation: null, ...fields,
});
const result = (fields: Partial<ExecutionResult> = {}): ExecutionResult => ({
  status: 'ok', stdout: '', stderr: '', compileOutput: '', exitCode: 0,
  timeMs: 3, memoryKb: 10, truncated: false, ...fields,
});
const provider = (fn: ExecutionProvider['execute']): ExecutionProvider => ({ name: 'fake', execute: fn });

// Minimal in-memory query builder. No connection, auth token or database
// access is used. Conditions are evaluated at write time to cover races.
function fixture(a: Row[] = [answer()], caseRows: Row[] = cases) {
  const tables: Record<string, Row[]> = {
    attempt_answers: a, coding_test_cases: caseRows,
    test_questions: [question], tests: [test],
    classrooms: [{ id: 'class', user_id: user.id }],
    students: [{ id: 'student', classroom_id: 'class' }],
    attempts: [{ id: 'attempt', test_id: 'test', status: 'submitted', score: 0, percentage: 0, student_record_id: 'student' }],
  };
  const updates: { table: string; patch: Row }[] = [];
  const from = (table: string) => {
    let predicates: Array<(row: Row) => boolean> = [];
    let patch: Row | null = null;
    let insert: Row | null = null;
    let single = false;
    const query = {
      select() { return query; },
      eq(col: string, value: unknown) { predicates.push((row) => row[col] === value); return query; },
      in(col: string, values: unknown[]) { predicates.push((row) => values.includes(row[col])); return query; },
      is(col: string, value: unknown) { predicates.push((row) => (row[col] ?? null) === value); return query; },
      order() { return query; },
      limit() { return query; },
      maybeSingle() { single = true; return query; },
      update(value: Row) { patch = value; return query; },
      insert(value: Row) { insert = value; return query; },
      then(resolve: (v: any) => void) {
        const rows = tables[table] ?? [];
        const matching = rows.filter((row) => predicates.every((match) => match(row)));
        if (patch) {
          updates.push({ table, patch });
          matching.forEach((row) => Object.assign(row, patch));
        }
        if (insert) rows.push({ id: 'inserted', ...insert });
        const data = single ? matching[0] ?? null : matching.map((row) => ({ ...row }));
        resolve({ data, error: null, count: matching.length });
      },
    };
    return query;
  };
  __setDbForTests({ from } as never);
  return { tables, updates };
}

beforeEach(() => {
  vi.stubEnv('CODE_RUNNER_PROVIDER', 'disabled');
  vi.stubEnv('CODE_RUNNER_LANGUAGES', '');
});
afterEach(() => {
  __setProviderForTests(null);
  __setDbForTests(null);
  vi.unstubAllEnvs();
});

describe('trusted coding-grade integrity', () => {
  it('preserves nonzero and explicit zero teacher grades without invoking the runner', async () => {
    for (const mark of [0, 8]) {
      const { tables, updates } = fixture([answer({ manual_score: mark, awarded_marks: mark, feedback: 'Teacher feedback' })]);
      const execute = vi.fn(async () => result({ stdout: '1' }));
      __setProviderForTests(provider(execute));
      await evaluateAttemptCoding('attempt', [question], readConfig({}));
      expect(execute).not.toHaveBeenCalled();
      expect(updates).toHaveLength(0);
      expect(tables.attempt_answers[0]).toMatchObject({ manual_score: mark, awarded_marks: mark, feedback: 'Teacher feedback' });
    }
  });

  it('guards against a teacher grading during a running re-evaluation', async () => {
    const { tables } = fixture();
    __setProviderForTests(provider(async ({ stdin }) => {
      Object.assign(tables.attempt_answers[0], { manual_score: 4, awarded_marks: 4, feedback: 'Reviewed during run' });
      return result({ stdout: stdin });
    }));
    await evaluateAttemptCoding('attempt', [question], readConfig({}));
    expect(tables.attempt_answers[0]).toMatchObject({ manual_score: 4, awarded_marks: 4, feedback: 'Reviewed during run' });
  });

  it('marks runner absence pending, never as a zero incorrect answer', async () => {
    const { tables } = fixture();
    await evaluateAttemptCoding('attempt', [question], readConfig({}));
    expect(tables.attempt_answers[0]).toMatchObject({
      auto_score: null, awarded_marks: null, needs_manual_review: true, evaluation: { status: 'runner_unavailable' },
    });
  });

  it('keeps provider-internal failure pending even for a successful HTTP response', async () => {
    const { tables } = fixture([answer({ auto_score: 0, awarded_marks: 0, evaluation: { status: 'evaluated', total: 2, results: [{ status: 'internal_error' }, { status: 'ok' }] } })]);
    __setProviderForTests(provider(async ({ stdin }) => stdin === '1' ? result({ stdout: stdin }) : result({ status: 'internal_error' })));
    await evaluateAttemptCoding('attempt', [question], readConfig({}));
    expect(tables.attempt_answers[0]).toMatchObject({
      auto_score: null, awarded_marks: null, needs_manual_review: true, evaluation: { status: 'runner_error' },
    });
  });

  it('retains a previous valid automatic score when the runner becomes unavailable', async () => {
    const prior = { status: 'evaluated', total: 2, results: [{ status: 'ok' }, { status: 'ok' }] };
    const { tables } = fixture([answer({ auto_score: 2.5, awarded_marks: 2.5, evaluation: prior })]);
    await evaluateAttemptCoding('attempt', [question], readConfig({}));
    expect(tables.attempt_answers[0]).toMatchObject({ auto_score: 2.5, awarded_marks: 2.5, needs_manual_review: false, evaluation: prior });
  });

  it('does not score an absent or invalid test set', async () => {
    for (const configured of [[], [{ ...cases[0], weight: 0 }]]) {
      const { tables } = fixture([answer()], configured);
      __setProviderForTests(provider(async () => result()));
      await evaluateAttemptCoding('attempt', [question], readConfig({}));
      expect(tables.attempt_answers[0]).toMatchObject({ awarded_marks: null, needs_manual_review: true, evaluation: { status: 'runner_error' } });
    }
  });

  it('still awards trusted weighted partial credit and genuine zero marks', async () => {
    const { tables } = fixture();
    __setProviderForTests(provider(async ({ stdin }) => result({ stdout: stdin === '1' ? '1' : 'wrong' })));
    await evaluateAttemptCoding('attempt', [question], readConfig({}));
    expect(tables.attempt_answers[0]).toMatchObject({ auto_score: 2.5, awarded_marks: 2.5, needs_manual_review: false, evaluation: { status: 'evaluated', passed: 1, total: 2 } });
    __setProviderForTests(provider(async () => result({ status: 'compile_error', compileOutput: 'syntax error', exitCode: 1 })));
    await evaluateAttemptCoding('attempt', [question], readConfig({}));
    expect(tables.attempt_answers[0]).toMatchObject({ auto_score: 0, awarded_marks: 0, needs_manual_review: false, evaluation: { status: 'compile_error' } });
  });

  it('distinguishes a blank submission from a runner failure', async () => {
    const { tables } = fixture();
    tables.attempt_answers[0].response = { language: 'python', source: ' ' };
    await evaluateAttemptCoding('attempt', [question], readConfig({}));
    expect(tables.attempt_answers[0]).toMatchObject({ auto_score: 0, awarded_marks: 0, needs_manual_review: false, evaluation: { status: 'no_submission' } });
  });

  it('leaves missing grade rows pending instead of evaluating a false zero', async () => {
    const { tables } = fixture([]);
    expect(await recomputeAttempt('attempt', test, null, true)).toMatchObject({ pendingManual: true, status: 'submitted' });
    expect(tables.attempts[0].status).toBe('submitted');
  });
  it('reopens an invalid prior evaluated score, keeping it hidden until grading', async () => {
    const { tables } = fixture([answer({ needs_manual_review: true })]);
    tables.attempts[0].status = 'evaluated';
    expect(await recomputeAttempt('attempt', test, null, true)).toMatchObject({ pendingManual: true, status: 'submitted' });
    expect(tables.attempts[0].status).toBe('submitted');
  });
  it('keeps ungraded submissions out of averages and per-question statistics', async () => {
    const { tables } = fixture([answer({ needs_manual_review: true })]);
    const pending = await testResults('test', user);
    expect(pending.metrics).toMatchObject({ submitted: 1, gradedCount: 0, pendingManualReview: 1, average: null, median: null, highest: null, passRate: null });
    expect(pending.perQuestion[0]).toMatchObject({ gradedCount: 0, averageMarks: null, averagePercent: null });
    tables.attempts.push({ id: 'graded', test_id: 'test', status: 'evaluated', score: 10, percentage: 100, student_record_id: 'student' });
    tables.attempt_answers.push(answer({ id: 'graded-answer', attempt_id: 'graded', auto_score: 10, awarded_marks: 10, needs_manual_review: false }));
    const results = await testResults('test', user);
    expect(results.metrics).toMatchObject({ submitted: 2, gradedCount: 1, pendingManualReview: 1, average: 100, median: 100, highest: 100, passRate: 100 });
    expect(results.perQuestion[0]).toMatchObject({ gradedCount: 1, averageMarks: 10, averagePercent: 100 });
  });
});