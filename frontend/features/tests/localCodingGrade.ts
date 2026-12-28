import type { LanguageId, RunResult, TestCase } from '../lms/types';
import { localOutputMatches, runLocalPreview, supportsLocalRun } from '../coding/localRunner';

type CaseOutcome = { hidden: boolean; status: 'passed' | 'wrong_output' | 'inconclusive'; timeMs: number | null };
export type LocalGradeSuggestion = { marks: number | null; results: CaseOutcome[]; total: number; passed: number; reason?: string };
type Execute = (language: LanguageId, source: string, mode: 'custom', stdin: string, cases: [], signal?: AbortSignal) => Promise<RunResult>;

/**
 * Teacher-only diagnostic. Hidden inputs are passed one at a time and expected
 * outputs stay in the teacher application, outside the untrusted runner.
 * Browser runtimes do not implement the authoritative judge's resource limits;
 * non-successful executions never imply a zero score.
 */
export async function suggestLocalCodingGrade(
  language: LanguageId, source: string, cases: TestCase[], maxMarks: number,
  timeLimitMs: number, signal?: AbortSignal, onProgress?: (completed: number, total: number) => void,
  execute: Execute = runLocalPreview,
): Promise<LocalGradeSuggestion> {
  if (!supportsLocalRun(language) || !source.trim()) throw Error('Local suggestions require a submitted Python or JavaScript answer.');
  if (!Number.isFinite(maxMarks) || maxMarks < 0 || !Number.isFinite(timeLimitMs) || timeLimitMs <= 0
    || !Array.isArray(cases) || cases.length < 1 || cases.length > 50
    || cases.some(c => typeof c.input !== 'string' || typeof c.expectedOutput !== 'string'
      || !Number.isFinite(c.weight) || c.weight <= 0 || typeof c.isHidden !== 'boolean')) {
    throw Error('Complete, valid teacher test cases and grading settings are required.');
  }

  const results: CaseOutcome[] = [];
  const totalWeight = cases.reduce((sum, c) => sum + c.weight, 0);
  let passedWeight = 0;
  let passed = 0;
  onProgress?.(0, cases.length);
  for (const testCase of cases) {
    signal?.throwIfAborted();
    const { run } = await execute(language, source, 'custom', testCase.input, [], signal);
    signal?.throwIfAborted();
    const successful = run?.status === 'ok' && !run.truncated &&
      (run.exitCode === null || run.exitCode === 0) && typeof run.stdout === 'string' &&
      (run.timeMs === null || run.timeMs <= timeLimitMs);
    if (!successful) {
      results.push({ hidden: testCase.isHidden, status: 'inconclusive', timeMs: run?.timeMs ?? null });
      onProgress?.(results.length, cases.length);
      return { marks: null, results, total: cases.length, passed, reason: 'The local runtime did not complete normally or exceeded the configured time. No marks inferred; inspect the code or use the trusted server runner.' };
    }
    const matches = localOutputMatches(run.stdout, testCase.expectedOutput);
    if (matches) { passedWeight += testCase.weight; passed++; }
    results.push({ hidden: testCase.isHidden, status: matches ? 'passed' : 'wrong_output', timeMs: run.timeMs });
    onProgress?.(results.length, cases.length);
  }
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) throw Error('Invalid total test-case weight.');
  return { marks: Math.round((passedWeight / totalWeight) * maxMarks * 100) / 100, results, total: cases.length, passed };
}
