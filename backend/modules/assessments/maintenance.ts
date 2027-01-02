import { ApiError } from '../core/http';

/** An expiring, opt-in guard; never changes an exam or an answer record. */
export function maintenanceUntil(now = Date.now(), raw = process.env.NEUROCLASS_EXAM_MAINTENANCE_UNTIL): string | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(raw)) return null;
  const stop = Date.parse(raw);
  if (!Number.isFinite(stop) || stop <= now) return null;
  return new Date(stop).toISOString();
}

export function requireExamStartAvailable() {
  const until = maintenanceUntil();
  if (until) throw new ApiError(503, 'New exam starts are temporarily paused for maintenance. Existing timed exams may save and submit as usual. Please try again after maintenance.', 'exam_maintenance', { until });
}
