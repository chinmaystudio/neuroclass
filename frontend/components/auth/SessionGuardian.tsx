import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured } from '../../database/supabase';
import { AlertCircle } from '../ui/icons-compat';
import { Button, Spinner } from '../ui';
import { usePageMeta } from '../../features/public/usePageMeta';

interface SessionGuardianProps {
  children: React.ReactNode;
  allowedRole?: 'teacher' | 'student';
}

const MissingConfigMessage = () => (
  <main id="main-content" tabIndex={-1} className="min-h-screen flex items-center justify-center bg-surface-2 px-4 py-20 overflow-y-auto">
    <div className="max-w-md w-full space-y-6 text-center bg-surface p-8 rounded-card border border-line shadow-raised">
      <div className="w-16 h-16 bg-warning-bg text-warning-ink rounded-card flex items-center justify-center mx-auto">
        <AlertCircle size={32} />
      </div>
      <div className="space-y-2">
        <h1 className="text-xl font-bold text-ink">Database Not Configured</h1>
        <p className="text-xs text-ink-2 leading-relaxed">
          The Supabase credentials are missing.
        </p>
      </div>
    </div>
  </main>
);

const RoleUnavailableMessage = () => {
  usePageMeta({ title: 'Classroom access unavailable', noindex: true });
  const { refreshAuth, logout } = useAuth();
  const [signingOut, setSigningOut] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState(false);

  const signOut = async () => {
    setSigningOut(true);
    setSignOutError(false);
    try { await logout(); }
    catch { setSignOutError(true); setSigningOut(false); }
  };

  return <main id="main-content" tabIndex={-1} className="min-h-screen flex items-center justify-center bg-canvas px-4 py-20">
    <div className="w-full max-w-md rounded-card border border-line bg-surface p-6 text-center shadow-card sm:p-8">
      <h1 className="text-page text-ink">Classroom access unavailable</h1>
      <p className="mt-3 text-body text-ink-2">Your account is signed in, but NeuroClass could not confirm your classroom role. No classroom data can be shown until that check succeeds.</p>
      <p className="mt-2 text-support text-ink-2">Try again when your connection is available. If the problem continues, contact the site administrator.</p>
      {signOutError && <p role="alert" className="mt-4 text-support text-danger-ink">Sign-out did not finish. Please try again.</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={() => void refreshAuth()} disabled={signingOut}>Retry account lookup</Button>
        <Button variant="outline" onClick={() => void signOut()} loading={signingOut}>Sign out</Button>
      </div>
    </div>
  </main>;
};

export const SessionGuardian: React.FC<SessionGuardianProps> = ({ children, allowedRole }) => {
  const { user, userRole, loading, needsRole } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured()) {
    return <MissingConfigMessage />;
  }

  if (loading) {
    return (
      <main id="main-content" tabIndex={-1} className="min-h-screen bg-surface-2 flex items-center justify-center">
        <Spinner label="Checking your classroom access." />
      </main>
    );
  }

  // Not logged in
  if (!user) {
    // Redirect to home page with intended path in state (optional)
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  // A session without a resolved role is not authorized to enter either portal.
  // This prevents a stale or tampered client-side role from granting access.
  if (!userRole) {
    return needsRole ? <Navigate to="/" state={{ from: location }} replace /> : <RoleUnavailableMessage />;
  }

  if (allowedRole && userRole !== allowedRole) {
    return <Navigate to={`/${userRole}`} replace />;
  }

  return <>{children}</>;
};
