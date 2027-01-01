// Invitation carries only the existing join code, never a session token.
export const INVITE_PATH = '/student/invite';
const KEY = 'nc-classroom-invite';
const TTL = 30 * 60 * 1000;
export function normalizeClassCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}
export function invitePath(code: string): string {
  const valid = normalizeClassCode(code);
  if (!valid) throw new Error('Invalid class code.');
  return INVITE_PATH + '#join=' + valid;
}
export function inviteCode(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return params.getAll('join').length === 1 && Array.from(params.keys()).length === 1
    ? normalizeClassCode(params.get('join')) : null;
}
export function rememberInvite(code: string): void {
  const valid = normalizeClassCode(code);
  if (!valid) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({ code: valid, expires: Date.now() + TTL })); } catch { /* storage is optional */ }
}
export function clearInvite(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* storage is optional */ }
}
export function consumeInviteDestination(role: 'teacher' | 'student'): string {
  let saved: { code?: unknown; expires?: unknown } | null = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { /* invalid or unavailable storage */ }
  clearInvite();
  if (role === 'student' && saved && typeof saved.expires === 'number' && saved.expires > Date.now() && saved.expires <= Date.now() + TTL) {
    const code = normalizeClassCode(saved.code);
    if (code) return invitePath(code);
  }
  return '/' + role;
}
