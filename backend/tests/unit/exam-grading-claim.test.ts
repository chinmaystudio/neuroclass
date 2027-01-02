import { describe, expect, it, vi } from 'vitest';
import { processGradeAfterSubmit } from '../../modules/assessments/grading';

describe('submission grading claim recovery', () => {
  it('retries an empty targeted claim and stops once grading is claimed', async () => {
    const claim = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce('complete');
    const wait = vi.fn(async (_ms: number) => {});
    expect(await processGradeAfterSubmit('attempt-fixture', claim, wait)).toBe('complete');
    expect(claim.mock.calls).toEqual([['attempt-fixture'], ['attempt-fixture'], ['attempt-fixture']]);
    expect(wait.mock.calls).toEqual([[20], [60]]);
  });
  it('bounds contention retries and leaves the durable job for its worker', async () => {
    const claim = vi.fn().mockResolvedValue(null);
    const wait = vi.fn(async (_ms: number) => {});
    expect(await processGradeAfterSubmit('attempt-fixture', claim, wait)).toBeNull();
    expect(claim).toHaveBeenCalledTimes(4);
    expect(wait.mock.calls).toEqual([[20], [60], [120]]);
  });
  it('does not rerun an already claimed grading retry or provider evaluation', async () => {
    const claim = vi.fn().mockResolvedValue('retry');
    const wait = vi.fn(async (_ms: number) => {});
    expect(await processGradeAfterSubmit('attempt-fixture', claim, wait)).toBe('retry');
    expect(claim).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });
});
