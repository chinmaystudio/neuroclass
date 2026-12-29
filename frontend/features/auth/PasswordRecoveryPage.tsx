import React from 'react';
import { Link } from 'react-router-dom';
import { BrandMark, Button, Field, InfoCard, Input, PasswordInput, Spinner, buttonClasses } from '../../components/ui';
import { createRecoveryAuthClient } from '../../database/supabase';
import { RECOVERY_PATH, RECOVERY_STORAGE_KEY, readRecoveryLocation, recoveryStorage, validNewPassword } from './recoveryPolicy';
import { usePageMeta } from '../public/usePageMeta';

type Stage = 'request' | 'pending' | 'ready' | 'invalid' | 'complete' | 'completeSignoutWarning';
let clientBundle: ReturnType<typeof createBundle> | undefined;
let exchangePromise: Promise<boolean> | undefined;
let terminalRecovery = false;
let verifiedRecoveryUid: string | null = null;

function createBundle() {
  const scoped = recoveryStorage(window.localStorage);
  const client = createRecoveryAuthClient(scoped.storage, RECOVERY_STORAGE_KEY);
  return { client, ...scoped };
}
function getBundle() { return clientBundle ??= createBundle(); }
function removeRecoveryQuery() {
  // Strip even failed/forged recovery parameters before showing links or messages.
  window.history.replaceState(window.history.state, '', RECOVERY_PATH);
}
async function exchangeRecovery(code: string): Promise<boolean> {
  const bundle = getBundle();
  let recoveredUid: string | null = null;
  const { data: { subscription } } = bundle.client.auth.onAuthStateChange((event, session) => {
    // Never perform auth calls inside the SDK listener's lock.
    if (event === 'PASSWORD_RECOVERY' && session?.user.id) recoveredUid = session.user.id;
  });
  try {
    const { data, error } = await bundle.client.auth.exchangeCodeForSession(code);
    if (error || !data.session || !data.user || recoveredUid !== data.user.id) {
      bundle.clearSession(); return false;
    }
    // Do not trust a route parameter or the ordinary signed-in user as proof of recovery.
    const verified = await bundle.client.auth.getUser();
    if (verified.error || verified.data.user?.id !== data.user.id || !verified.data.user.email) {
      bundle.clearSession(); return false;
    }
    verifiedRecoveryUid = data.user.id;
    return true;
  } catch { bundle.clearSession(); return false; }
  finally { subscription.unsubscribe(); }
}
function startExchange(code: string): Promise<boolean> {
  if (terminalRecovery) return Promise.resolve(false);
  // StrictMode and the two effect subscriptions must reuse a single one-use exchange.
  return exchangePromise ??= exchangeRecovery(code);
}

export const PasswordRecoveryPage: React.FC = () => {
  usePageMeta({ title: 'Password recovery', noindex: true });
  const [initial] = React.useState(() => readRecoveryLocation(new URL(window.location.href)));
  const [stage, setStage] = React.useState<Stage>(initial.kind === 'exchange' ? 'pending' : initial.kind === 'invalid' ? 'invalid' : 'request');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmation, setConfirmation] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [cooldown, setCooldown] = React.useState(false);
  const timer = React.useRef<number | undefined>(undefined);
  const submitting = React.useRef(false);

  React.useEffect(() => {
    let active = true;
    removeRecoveryQuery();
    if (initial.kind === 'exchange') void startExchange(initial.code).then(ok => {
      if (active) setStage(ok ? 'ready' : 'invalid');
    }).catch(() => { if (active) setStage('invalid'); });
    return () => { active = false; };
  }, [initial]);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  async function requestReset(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current || cooldown) return;
    submitting.current = true; setBusy(true); setMessage('');
    try {
      // The verifier must survive an email link opening in another tab of this browser.
      // Probe only our own ephemeral key; never fall back to an insecure implicit flow.
      const probe = RECOVERY_STORAGE_KEY + '-storage-probe';
      window.localStorage.setItem(probe, '1'); window.localStorage.removeItem(probe);
      const bundle = getBundle();
      bundle.clearSession();
      await bundle.client.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: window.location.origin + RECOVERY_PATH });
      // Don't disclose whether this email exists or whether its mailbox is permitted.
      setMessage('If the address can receive a recovery email, instructions will arrive shortly. Check spam and open the link in the same browser profile. If nothing arrives, contact NeuroClass support.');
      setCooldown(true);
      timer.current = window.setTimeout(() => setCooldown(false), 60_000);
    } catch {
      setMessage('The recovery request could not be completed. Make sure browser storage is enabled, then retry or contact support.');
    } finally { submitting.current = false; setBusy(false); }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (stage !== 'ready' || terminalRecovery || submitting.current || !validNewPassword(password, confirmation)) return;
    submitting.current = true; setBusy(true); setMessage('');
    const bundle = getBundle();
    try {
      // Re-check that the isolated authenticated recovery session has not expired.
      const verified = await bundle.client.auth.getUser();
      if (verified.error || !verified.data.user || verified.data.user.id !== verifiedRecoveryUid) { bundle.clearSession(); terminalRecovery = true; setStage('invalid'); return; }
      const result = await bundle.client.auth.updateUser({ password });
      if (result.error) { setMessage('Password could not be updated. Try a different strong password, or request a fresh recovery link.'); return; }
      terminalRecovery = true;
      setPassword(''); setConfirmation('');
      // Explicitly revoke other refresh sessions; report an uncertain sign-out honestly.
      try {
        const signout = await bundle.client.auth.signOut({ scope: 'global' });
        setStage(signout.error ? 'completeSignoutWarning' : 'complete');
      } catch { setStage('completeSignoutWarning'); }
      finally { bundle.clearSession(); }
    } catch {
      setMessage('Password update could not be confirmed. Try signing in or request a fresh recovery link.');
    } finally { submitting.current = false; setBusy(false); }
  }

  return <main id="main-content" className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-5 px-5 py-10 text-ink">
    <BrandMark />
    <h1 className="text-3xl font-semibold">{stage === 'ready' ? 'Choose a new password' : 'Password recovery'}</h1>
    {stage === 'request' && <form onSubmit={requestReset} className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
      <p className="text-body text-ink-2">Enter the email you use to sign in. Open the recovery link in the same browser profile, not another device or private window.</p>
      <Field label="Email" required><Input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} /></Field>
      <Button type="submit" loading={busy} disabled={cooldown}>Send recovery link</Button>
      {message && <InfoCard tone="info"><span>{message}</span></InfoCard>}
      <Link className="text-primary underline" to="/contact">Contact support</Link>
    </form>}
    {stage === 'pending' && <Spinner label="Verifying your recovery link." />}
    {stage === 'invalid' && <InfoCard tone="danger"><p>This link cannot be verified. It may have expired, already been used, or been opened in another browser. Request a new link in this browser.</p><a href={RECOVERY_PATH} className={buttonClasses('outline','md','mt-3')}>Request another link</a></InfoCard>}
    {stage === 'ready' && <form onSubmit={changePassword} className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
      <p className="text-body text-ink-2">Use a unique password of at least 12 characters. Do not reuse passwords from other services.</p>
      <Field label="New password" required><PasswordInput autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={12} maxLength={128} required /></Field>
      <Field label="Confirm new password" required><PasswordInput autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} minLength={12} maxLength={128} required /></Field>
      {confirmation && password !== confirmation && <p role="alert" className="text-danger-ink">Passwords must match.</p>}
      {message && <InfoCard tone="danger"><span>{message}</span></InfoCard>}
      <Button type="submit" disabled={!validNewPassword(password, confirmation)} loading={busy}>Update password</Button>
    </form>}
    {(stage === 'complete' || stage === 'completeSignoutWarning') && <InfoCard tone={stage === 'complete' ? 'success' : 'warning'}><p>Password updated. {stage === 'complete' ? 'Sign in again with your new password.' : 'Sign-out from other devices could not be confirmed; sign in again and contact support if needed.'}</p></InfoCard>}
    <a href="/" className={buttonClasses('outline')}>Back to NeuroClass</a>
  </main>;
};
