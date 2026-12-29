import { createClient } from '@supabase/supabase-js';

const defaultSupabaseUrl = 'https://hdjtgyvdlxwntfriqhff.supabase.co';
const defaultSupabasePublishableKey = 'sb_publishable_t2cJNXXRJV_ZmOKyKEAHjA_81pd2cbl';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || defaultSupabaseUrl;
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim() || defaultSupabasePublishableKey;

/** Public Auth settings only. No user session, OAuth secret, or private profile is sent. */
export async function googleProviderEnabled(): Promise<boolean | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(supabaseUrl.replace(/\/+$/, '') + '/auth/v1/settings', {
      headers: { apikey: supabaseKey }, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal,
    });
    if (!res.ok) return null;
    const settings = await res.json();
    return typeof settings?.external?.google === 'boolean' ? settings.external.google : null;
  } catch { return null; } // Some custom gateways do not expose settings; allow the SDK's normal flow.
  finally { window.clearTimeout(timeout); }
}

export const isSupabaseConfigured = () => Boolean(supabaseUrl && supabaseKey);

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseKey || 'placeholder',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: typeof window === 'undefined' || window.location.pathname !== '/auth/recovery',
      // PKCE is the recommended OAuth flow for browser apps (Google sign-in).
      flowType: 'pkce',
    },
  }
);

// Separately scoped SDK client: no ordinary portal session is promoted to a recovery session.
export function createRecoveryAuthClient(storage: { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }, storageKey: string) {
  return createClient(supabaseUrl, supabaseKey, {
    auth: { storage, storageKey, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce' },
  });
}
