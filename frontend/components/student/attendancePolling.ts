import { getApiUrl } from '../../config/apiConfig';

export type AttendanceSession = {
  id: string;
  session_code?: string;
  radius_meters?: number;
};

/** Fetch only real server-confirmed sessions. Network/HTTP/malformed responses
 * reject instead of being treated as a successful absence of attendance. */
export async function fetchActiveAttendance(classroomId: string, token: string, signal: AbortSignal): Promise<AttendanceSession | null> {
  const response = await fetch(getApiUrl('/api/attendance/active') + '?classroomId=' + encodeURIComponent(classroomId), {
    headers: { Authorization: 'Bearer ' + token },
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Attendance request failed (' + response.status + ')');
  const payload: { session?: AttendanceSession | null } = await response.json();
  if (payload.session === null) return null;
  if (!payload.session || typeof payload.session.id !== 'string') throw new Error('Invalid attendance response');
  return payload.session;
}
