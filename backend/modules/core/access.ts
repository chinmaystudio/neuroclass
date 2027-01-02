import { db, dbFail, forbidden, notFound, unavailable, type AuthedUser } from './http';
import { lookupEnrollment, verifiedLoginEmail } from './membership';

export type ClassroomRow = { id: string; name: string; code?: string; subject?: string | null; user_id: string };
export type EnrollmentRow = { id: string; classroom_id: string; user_id: string | null; name: string; email: string | null; roll_number?: string | null; face_registration_status?: string | null };

export type ClassroomAccess =
  | { role: 'teacher'; classroom: ClassroomRow; enrollment: null }
  | { role: 'student'; classroom: ClassroomRow; enrollment: EnrollmentRow };

export async function getClassroom(classroomId: string): Promise<ClassroomRow> {
  const { data, error } = await db().from('classrooms').select('id,name,code,subject,user_id').eq('id', classroomId).maybeSingle();
  if (error) dbFail('classroom lookup', error);
  // Same response for "missing" and "not yours" so classroom IDs cannot be probed.
  if (!data) throw notFound('Classroom not found.');
  return data as ClassroomRow;
}

// MCP access tokens carry a profile, not an Auth email-verification assertion.
// Recheck the actual Auth user only when a legacy email fallback is needed,
// and share the result across lookups within this authenticated request.
const confirmedEmailByRequest = new WeakMap<AuthedUser, Promise<string | null>>();
export function confirmedEnrollmentEmail(user: AuthedUser): Promise<string | null> {
  if (user.authSource !== 'mcp') return Promise.resolve(verifiedLoginEmail(user.user));
  const existing = confirmedEmailByRequest.get(user);
  if (existing) return existing;
  const check = (async () => {
    const { data, error } = await db().auth.admin.getUserById(user.id);
    if (error) throw unavailable('Unable to verify legacy classroom membership.');
    return data.user?.id === user.id ? verifiedLoginEmail(data.user) : null;
  })();
  confirmedEmailByRequest.set(user, check);
  return check;
}

export async function findEnrollment(classroomId: string, user: AuthedUser): Promise<EnrollmentRow | null> {
  const columns = 'id,classroom_id,user_id,name,email,roll_number,face_registration_status';
  const result = await lookupEnrollment(db(), classroomId, user.id, () => confirmedEnrollmentEmail(user), columns);
  if (result.error) dbFail('enrollment lookup', result.error);
  return result.data as unknown as EnrollmentRow | null;
}

/** Resolves whether the caller is the classroom owner or an enrolled student. */
export async function resolveClassroomAccess(classroomId: string, user: AuthedUser): Promise<ClassroomAccess> {
  // MCP grants have a synthetic profile. Avoid an unnecessary Auth admin
  // lookup for the classroom owner before checking legacy enrollment.
  if (user.authSource === 'mcp') {
    const classroom = await getClassroom(classroomId);
    if (classroom.user_id === user.id) return { role: 'teacher', classroom, enrollment: null };
    const enrollment = await findEnrollment(classroomId, user);
    if (enrollment) return { role: 'student', classroom, enrollment };
    throw notFound('Classroom not found.');
  }
  // Both lookups only need the classroom id: run them together (one round trip
  // of latency instead of two on every student request).
  const [classroom, enrollment] = await Promise.all([getClassroom(classroomId), findEnrollment(classroomId, user)]);
  if (classroom.user_id === user.id) return { role: 'teacher', classroom, enrollment: null };
  if (enrollment) return { role: 'student', classroom, enrollment };
  throw notFound('Classroom not found.');
}

export async function requireTeacher(classroomId: string, user: AuthedUser) {
  const access = await resolveClassroomAccess(classroomId, user);
  if (access.role !== 'teacher') throw forbidden('Only the classroom teacher can do this.');
  return access;
}

export async function requireStudent(classroomId: string, user: AuthedUser) {
  const access = await resolveClassroomAccess(classroomId, user);
  if (access.role !== 'student') throw forbidden('Only enrolled students can do this.');
  return access as Extract<ClassroomAccess, { role: 'student' }>;
}

export async function audit(entry: { actor: string; classroomId?: string | null; entityType: string; entityId?: string | null; action: string; details?: Record<string, unknown> }) {
  const { error } = await db().from('assessment_audit_logs').insert({
    actor_user_id: entry.actor,
    classroom_id: entry.classroomId ?? null,
    entity_type: entry.entityType,
    entity_id: entry.entityId ?? null,
    action: entry.action,
    details: entry.details ?? {},
  });
  // Auditing must never block the primary action, but failures are logged.
  if (error) console.error('[audit] insert failed', error.code, error.message);
}
