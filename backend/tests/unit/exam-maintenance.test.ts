import { describe, expect, it, vi } from 'vitest';
import { maintenanceUntil, requireExamStartAvailable } from '../../modules/assessments/maintenance';

describe('bounded exam maintenance window', () => {
  it('is off by default and rejects malformed or expired times', () => {
    const now=Date.parse('2027-01-02T08:00:00Z');
    expect(maintenanceUntil(now,'')).toBeNull();
    expect(maintenanceUntil(now,'true')).toBeNull();
    expect(maintenanceUntil(now,'2027-01-02T07:59:00Z')).toBeNull();
    expect(maintenanceUntil(now,'2027-01-02T08:00:00Z')).toBeNull();
    expect(maintenanceUntil(now,'2027-01-02T08:30:00Z')).toBe('2027-01-02T08:30:00.000Z');
  });
  it('rejects new starts with an explicit retry time but releases automatically', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2027-01-02T08:00:00Z'));
      vi.stubEnv('NEUROCLASS_EXAM_MAINTENANCE_UNTIL','2027-01-02T08:30:00Z');
      expect(()=>requireExamStartAvailable()).toThrow('New exam starts are temporarily paused');
      vi.setSystemTime(new Date('2027-01-02T08:31:00Z'));
      expect(()=>requireExamStartAvailable()).not.toThrow();
    } finally {vi.unstubAllEnvs();vi.useRealTimers();}
  });
});
