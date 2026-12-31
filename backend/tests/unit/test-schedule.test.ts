import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { __setDbForTests } from '../../modules/core/http';

const { requireTeacher, audit, countAttempts, loadTestWithAccess } = vi.hoisted(() => ({
  requireTeacher: vi.fn(async () => ({})),
  audit: vi.fn(async () => undefined),
  countAttempts: vi.fn(async () => 0),
  loadTestWithAccess: vi.fn(async () => ({
    test: { id: 'test', classroom_id: 'classroom', status: 'draft', scheduled_start: '2026-12-31T11:00:00Z', scheduled_end: '2026-12-31T12:00:00Z' },
    access: { role: 'teacher' },
  })),
}));
vi.mock('../../modules/core/access', () => ({ requireTeacher, audit }));
vi.mock('../../modules/assessments/repo', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../modules/assessments/repo')>(),
  countAttempts, loadTestWithAccess,
}));
import { createTest, updateTest } from '../../modules/assessments/teacher';

const user = { id: 'fixture' } as any;
const fixture = { title: 'Test schedule', durationMinutes: 5, config: {}, security: {} };
const from = vi.fn();
let written: Record<string, unknown>;
beforeEach(() => {
  written = {};
  from.mockClear();
  const chain = {
    insert(value: Record<string, unknown>) { written = value; return chain; },
    update(value: Record<string, unknown>) { written = value; return chain; },
    eq() { return chain; }, select() { return chain; },
    single() { return Promise.resolve({ data: { id: 'test', classroom_id: 'classroom', ...written }, error: null }); },
  };
  from.mockReturnValue(chain);
  __setDbForTests({ from } as any);
});
afterEach(() => __setDbForTests(null));
describe('teacher test scheduling request', () => {
  it('rejects reversed dates before any database write', async () => {
    await expect(createTest('classroom', user, { ...fixture, scheduledStart: '2026-12-31T11:00:00Z', scheduledEnd: '2026-12-31T10:00:00Z' })).rejects.toMatchObject({ status: 400, message: 'The end time must be after the start time.' });
    expect(from).not.toHaveBeenCalled();
  });
  it('accepts a valid five minute test', async () => {
    await expect(createTest('classroom', user, { ...fixture, scheduledStart: '2026-12-31T11:00:00Z', scheduledEnd: '2026-12-31T11:05:00Z' })).resolves.toMatchObject({ id: 'test' });
    expect(written).toMatchObject({ scheduled_start: '2026-12-31T11:00:00Z', scheduled_end: '2026-12-31T11:05:00Z', status: 'draft' });
  });
  it('permits explicitly clearing an opening date without using its stale value', async () => {
    await expect(updateTest('test', user, { scheduledStart: null, scheduledEnd: '2026-12-31T10:00:00Z' })).resolves.toMatchObject({ id: 'test' });
    expect(written).toMatchObject({ scheduled_start: null, scheduled_end: '2026-12-31T10:00:00Z' });
  });
  it('rejects a patch reversing the schedule, including the unchanged date', async () => {
    await expect(updateTest('test', user, { scheduledEnd: '2026-12-31T10:00:00Z' })).rejects.toMatchObject({ status: 400 });
    expect(from).not.toHaveBeenCalled();
  });
});
