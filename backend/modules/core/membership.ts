import type { SupabaseClient, User } from '@supabase/supabase-js';

type EmailOwner = Pick<User, 'email' | 'email_confirmed_at'>;
export function verifiedLoginEmail(user: EmailOwner): string | null {
  return user.email_confirmed_at && user.email?.trim() ? user.email.trim().toLowerCase() : null;
}

/** PostgREST ILIKE accepts wildcards. Escape them and still recheck exactness. */
export function exactEmailPattern(email: string) {
  return email.replace(/[\\%_*]/g, '\\$&');
}

export function matchesLegacyEmail(row: { email?: unknown; user_id?: unknown } | null | undefined, email: string) {
  return row?.user_id === null && typeof row.email === 'string' && row.email.toLowerCase() === email;
}

/** A requested roster ID may be used only by its linked user or verified legacy owner. */
export function enrollmentBelongsTo(row: { email?: unknown; user_id?: unknown }, user: Pick<User, 'id' | 'email' | 'email_confirmed_at'>) {
  if (row.user_id === user.id) return true;
  const email = verifiedLoginEmail(user);
  return Boolean(email && matchesLegacyEmail(row, email));
}

/**
 * A linked roster row is authoritative. Only a confirmed login email may
 * match an unlinked historical roster entry; never use user-supplied metadata.
 * An exact JS comparison is defense-in-depth against PostgREST wildcard aliases.
 */
export async function lookupEnrollment(
  client: SupabaseClient,
  classroomId: string,
  userId: string,
  verifiedEmail: () => Promise<string | null> | string | null,
  columns: string,
) {
  const byUser = await client.from('students').select(columns).eq('classroom_id', classroomId).eq('user_id', userId).limit(1).maybeSingle();
  if (byUser.error || byUser.data) return byUser;
  const email = await verifiedEmail();
  if (!email) return { data: null, error: null };
  const fallback = await client.from('students').select(columns).eq('classroom_id', classroomId)
    .is('user_id', null).ilike('email', exactEmailPattern(email)).limit(2);
  if (fallback.error) return { data: null, error: fallback.error };
  const exact = (fallback.data ?? []).filter(row => matchesLegacyEmail(row as unknown as { email?: unknown; user_id?: unknown }, email));
  return { data: exact.length === 1 ? exact[0] : null, error: null };
}
