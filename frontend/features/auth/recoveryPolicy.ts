/** Password recovery uses a separate PKCE verifier and an in-memory auth session. */
export const RECOVERY_PATH = '/auth/recovery';
export const RECOVERY_STORAGE_KEY = 'nc-password-recovery-v1';
const VERIFIER_KEY = RECOVERY_STORAGE_KEY + '-code-verifier';
const VERIFIER_TTL_MS = 60 * 60 * 1000;

type BrowserStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function recoveryStorage(persistent: BrowserStore, now = Date.now) {
  const memory = new Map<string, string>();
  const storage = {
    getItem(key: string): string | null {
      if (key !== VERIFIER_KEY) return memory.get(key) ?? null;
      try {
        const raw = persistent.getItem(key);
        if (!raw) return null;
        const item = JSON.parse(raw);
        if (typeof item.value !== 'string' || typeof item.expires !== 'number' || item.expires <= now()) {
          persistent.removeItem(key);
          return null;
        }
        return item.value;
      } catch { return null; }
    },
    setItem(key: string, value: string) {
      if (key === VERIFIER_KEY) persistent.setItem(key, JSON.stringify({ value, expires: now() + VERIFIER_TTL_MS }));
      else memory.set(key, value);
    },
    removeItem(key: string) {
      if (key === VERIFIER_KEY) { try { persistent.removeItem(key); } catch { /* storage was disabled */ } }
      else memory.delete(key);
    },
  };
  return { storage, clearSession: () => memory.clear() };
}

export type RecoveryLocation = { kind: 'request' } | { kind: 'invalid' } | { kind: 'exchange'; code: string };
export function readRecoveryLocation(url: URL): RecoveryLocation {
  if (url.pathname !== RECOVERY_PATH) return { kind: 'invalid' };
  // Never accept a bearer token, arbitrary redirect, implicit fragment or duplicate code.
  if (url.hash || url.searchParams.has('error') || url.searchParams.has('error_code') || url.searchParams.has('error_description')) return { kind: 'invalid' };
  if (!url.search) return { kind: 'request' };
  const codes = url.searchParams.getAll('code');
  if (codes.length !== 1 || [...url.searchParams.keys()].some(key => key !== 'code') || !/^[A-Za-z0-9_-]{16,512}$/.test(codes[0])) return { kind: 'invalid' };
  return { kind: 'exchange', code: codes[0] };
}

export function validNewPassword(password: string, confirmation: string): boolean {
  return password === confirmation && password.length >= 12 && password.length <= 128 && password.trim().length > 0;
}
