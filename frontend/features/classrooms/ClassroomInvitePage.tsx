import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button, buttonClasses, Card, Spinner } from '../../components/ui';
import { JoinClassWizard } from '../../components/student/JoinClassWizard';
import { usePageMeta } from '../public/usePageMeta';
import { clearInvite, inviteCode, rememberInvite } from './invite';

export default function ClassroomInvitePage({ onLaunchAuth }: { onLaunchAuth: (mode: 'signin' | 'signup') => void }) {
  const { user, userRole, loading, needsRole, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const code = inviteCode(location.hash);
  const [error, setError] = React.useState('');
  usePageMeta({ title: 'Join a classroom', noindex: true });
  const start = (mode: 'signin' | 'signup') => {
    if (code) rememberInvite(code);
    onLaunchAuth(mode);
  };
  const finish = () => { clearInvite(); navigate('/student/classes', { replace: true }); };
  const validStudent = Boolean(code && user && userRole === 'student' && !loading);
  React.useEffect(() => { if (validStudent) clearInvite(); }, [validStudent]);
  return <main id="main-content" className="min-h-screen flex items-center justify-center bg-canvas px-4 py-10">
    <Card className="w-full max-w-lg space-y-4 text-center">
      <Link to="/" className="text-primary font-semibold">NeuroClass</Link>
      <h1 className="text-page text-ink">Join a classroom</h1>
      {!code ? <><p role="alert" className="text-danger-ink">This invitation link is invalid. Ask your teacher for a new link.</p><Link to="/" className={buttonClasses('outline')}>Home</Link></>
        : loading ? <Spinner label="Checking your account." />
        : !user ? <><p className="text-body text-ink-2">Sign in as a student to join using this invitation. If you create an account, confirm your email when required, then return to this link.</p><div className="flex flex-wrap justify-center gap-2"><Button onClick={() => start('signin')}>Sign in</Button><Button variant="outline" onClick={() => start('signup')}>Create student account</Button></div></>
        : userRole === 'teacher' ? <><p className="text-body text-ink-2">This invitation is for students. Sign out and use a student account to join.</p><div className="flex justify-center gap-2"><Button onClick={() => void logout().catch(() => setError('Sign-out failed. Try again.'))}>Sign out</Button><Link to="/teacher" className={buttonClasses('outline')}>Teacher dashboard</Link></div></>
        : needsRole ? <p className="text-support">Choose Student in the account setup dialog to continue.</p>
        : validStudent ? <p className="text-support">Complete the classroom enrollment form. You will not join until you confirm it.</p>
        : <p role="alert">Your student role could not be verified. Sign in again or contact support.</p>}
      {error && <p role="alert" className="text-danger-ink">{error}</p>}
    </Card>
    {validStudent && <JoinClassWizard key={code!} initialCode={code!} isOpen onClose={finish} onSuccess={finish} />}
  </main>;
}
