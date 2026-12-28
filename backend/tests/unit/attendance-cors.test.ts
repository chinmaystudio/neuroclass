import { describe, expect, it, vi } from 'vitest';

// Simulate legacy service responses that omitted their request origin, including errors.
const { serviceResponse } = vi.hoisted(() => ({ serviceResponse: vi.fn(async () => new Response(JSON.stringify({ error: 'fixture' }), {
  status: 401,
  headers: { 'Content-Type': 'application/json' },
})) }));
vi.mock('../../services/attendanceApi', () => ({
  getActiveAttendanceSession: serviceResponse,
  correctAttendance: serviceResponse,
  verifyAttendanceLocation: serviceResponse,
  createAttendanceSession: serviceResponse,
  closeAttendanceSession: serviceResponse,
  verifyStudentFaceAttendance: serviceResponse,
  markTeacherAttendance: serviceResponse,
  verifyAttendance: serviceResponse,
}));

import * as active from '../../app/api/attendance/active/route';
import * as correct from '../../app/api/attendance/correct/route';
import * as location from '../../app/api/attendance/location/route';
import * as session from '../../app/api/attendance/session/route';
import * as studentFace from '../../app/api/attendance/student-face/route';
import * as teacherMark from '../../app/api/attendance/teacher-mark/route';
import * as verify from '../../app/api/attendance/verify/route';

const origin = 'https://neuroclass.pages.dev';
const endpoints = [
  { label: 'active GET', route: active.GET, method: 'GET' },
  { label: 'correct POST', route: correct.POST, method: 'POST' },
  { label: 'location POST', route: location.POST, method: 'POST' },
  { label: 'session POST', route: session.POST, method: 'POST' },
  { label: 'session PATCH', route: session.PATCH, method: 'PATCH' },
  { label: 'student-face POST', route: studentFace.POST, method: 'POST' },
  { label: 'teacher-mark POST', route: teacherMark.POST, method: 'POST' },
  { label: 'verify POST', route: verify.POST, method: 'POST' },
];

describe('legacy attendance route CORS', () => {
  it.each(endpoints)('$label preserves error status and allows the configured web origin', async ({ route, method }) => {
    const response = await route(new Request('https://fixture.invalid', { method, headers: { Origin: origin } }));
    expect(response.status).toBe(401);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(response.headers.get('Vary')).toContain('Origin');
    expect(await response.json()).toEqual({ error: 'fixture' });
  });
  it.each(endpoints)('$label does not authorize an unrelated origin', async ({ route, method }) => {
    const response = await route(new Request('https://fixture.invalid', { method, headers: { Origin: 'https://evil.invalid' } }));
    expect(response.headers.has('Access-Control-Allow-Origin')).toBe(false);
  });
  it('successful active response is private and uncached', async () => {
    serviceResponse.mockImplementationOnce(async () => Response.json({ session: { id: 'fixture' } }));
    const response = await active.GET(new Request('https://fixture.invalid', { headers: { Origin: origin } }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ session: { id: 'fixture' } });
  });
  it('preflight agrees with actual active response', async () => {
    const request = new Request('https://fixture.invalid', { method: 'OPTIONS', headers: { Origin: origin } });
    const response = await active.OPTIONS(request);
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
  });
});
