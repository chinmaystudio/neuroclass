import React, { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation, useParams } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import Navbar from './components/common/Navbar';
import { Landing } from './features/landing/Landing';
import { AuthCallbackPage, RoleChooser } from './features/auth/GoogleAuth';
import { PasswordRecoveryPage } from './features/auth/PasswordRecoveryPage';
import { INVITE_PATH, clearInvite, consumeInviteDestination, inviteCode } from './features/classrooms/invite';
import { AboutPage, ContactPage, NotFoundPage, PrivacyPage, TermsPage } from './features/public/InfoPages';
import { DownloadPage } from './features/public/DownloadPage';
import { GuidePage, HelpIndexPage } from './features/public/HelpPages';
import { AnimatePresence } from 'motion/react';
import { AuthModal } from './components/auth/AuthModal';
import { SessionGuardian } from './components/auth/SessionGuardian';
import { Button, FeedbackProvider, Spinner } from './components/ui';
import { RouteErrorBoundary } from './components/common/RouteErrorBoundary';
import { ReleaseNotice, ReleaseNotesPage } from './features/public/ReleaseNotes';

// Dashboards pull in TensorFlow, camera and attendance code. Loading them on
// demand keeps the public landing page small.
const InstructorDashboard = lazy(() => import('./components/instructor/InstructorDashboard').then((m) => ({ default: m.InstructorDashboard })));
const SecureExam = lazy(() => import('./features/exam/SecureExam'));

// A pasted link must not spend a student's attempt. Only a deliberate start
// from the dashboard arms the history entry. Reload retains that entry.
function ExamRoute() {
  const { testId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  if (!testId || state?.openExam !== testId) return <Navigate to="/student/tests" replace />;
  return <SecureExam key={testId} testId={testId} onExit={() => navigate('/student/tests', { replace: true })} />;
}

const StudentDashboard = lazy(() => import('./components/student/StudentDashboard').then((m) => ({ default: m.StudentDashboard })));
const AIModuleDashboard = lazy(() => import('./components/ai/AIModuleDashboard').then((m) => ({ default: m.AIModuleDashboard })));
const DirectoryConsentPage = lazy(() => import('./features/auth/DirectoryConsentPage'));
const ClassroomInvitePage = lazy(() => import('./features/classrooms/ClassroomInvitePage'));
const UIKitShowcase = lazy(() => import('./features/ui-kit/UIKitShowcase'));
const MobileAttendanceHandoff = lazy(() => import('./components/auth/MobileAttendanceHandoff').then((m) => ({ default: m.MobileAttendanceHandoff })));
const MobileStudentAttendancePortal = lazy(() => import('./components/attendance/MobileAttendancePortals').then((m) => ({ default: m.MobileStudentAttendancePortal })));
const MobileTeacherAttendancePortal = lazy(() => import('./components/attendance/MobileAttendancePortals').then((m) => ({ default: m.MobileTeacherAttendancePortal })));

const PageFallback = () => (
  <div className="flex min-h-[60vh] items-center justify-center"><Spinner label="Loading…" /></div>
);

const Home = ({ onLaunchAuth }: { onLaunchAuth: (mode: 'signin' | 'signup') => void }) => (
  <Landing onSignIn={() => onLaunchAuth('signin')} onSignUp={() => onLaunchAuth('signup')} />
);

const AppContent = () => {
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [showAIModule, setShowAIModule] = useState(false);
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();

  const openAuth = (mode: 'signin' | 'signup') => {
    if (pathname !== INVITE_PATH) clearInvite();
    setAuthMode(mode);
    setIsAuthModalOpen(true);
  };

  const handleAuthSuccess = (role: 'teacher' | 'student') => {
    setIsAuthModalOpen(false);
    if (pathname === INVITE_PATH && inviteCode(hash)) { if (role === 'teacher') clearInvite(); return; }
    navigate(consumeInviteDestination(role));
  };

  return (
    <div className="relative min-h-screen bg-canvas font-sans text-ink">

      <Navbar onLogin={openAuth} />
      <RoleChooser />

      <div className="relative z-10">
        <RouteErrorBoundary pathname={pathname}>
        <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Home onLaunchAuth={openAuth} />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path={INVITE_PATH} element={<ClassroomInvitePage onLaunchAuth={openAuth} />} />
          <Route path="/connect/neuroclass" element={<DirectoryConsentPage />} />
          <Route path="/help" element={<HelpIndexPage />} />
          <Route path="/help/:slug" element={<GuidePage />} />
          <Route path="/download" element={<DownloadPage />} />
          <Route path="/release-notes" element={<ReleaseNotesPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/ui-kit" element={<UIKitShowcase />} />
          <Route path="/attendance/mobile-handoff" element={<MobileAttendanceHandoff />} />
          <Route
            path="/attendance/teacher"
            element={<SessionGuardian><MobileTeacherAttendancePortal /></SessionGuardian>}
          />
          <Route
            path="/attendance/student"
            element={<SessionGuardian><MobileStudentAttendancePortal /></SessionGuardian>}
          />
          
          <Route 
            path="/teacher/*" 
            element={
              <SessionGuardian allowedRole="teacher">
                <InstructorDashboard />
              </SessionGuardian>
            } 
          />
          
          <Route path="/student/exam/:testId" element={<SessionGuardian allowedRole="student"><ExamRoute /></SessionGuardian>} />
          <Route 
            path="/student/*" 
            element={
              <SessionGuardian allowedRole="student">
                <StudentDashboard />
              </SessionGuardian>
            } 
          />

          {/* Unknown URLs get a real "not found" page (noindex) instead of a silent redirect. */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </Suspense>
        </RouteErrorBoundary>
      </div>

      {!isAuthModalOpen && !showAIModule && <ReleaseNotice pathname={pathname} />}
      <AnimatePresence>
        {showAIModule && (
          <RouteErrorBoundary pathname={pathname} fallback={<div role="alert" className="fixed inset-x-4 top-20 z-[200] mx-auto max-w-sm rounded-card border border-line bg-surface p-5 shadow-dialog">
            <p className="text-body text-ink">The AI panel could not load. Your current page has not been reloaded.</p>
            <Button className="mt-3" onClick={() => setShowAIModule(false)}>Close panel</Button>
          </div>}>
            <Suspense fallback={null}>
              <AIModuleDashboard onClose={() => setShowAIModule(false)} />
            </Suspense>
          </RouteErrorBoundary>
        )}
      </AnimatePresence>
      
      {/* Note: In AuthModal we might want to respect the 'authMode' passed from App.tsx */}
      <AuthModal 
        isOpen={isAuthModalOpen} 
        onClose={() => { setIsAuthModalOpen(false); if (pathname === INVITE_PATH) clearInvite(); }}
        onSelectRole={handleAuthSuccess}
        initialMode={authMode}
      />
    </div>
  );
};

function AppRoot() {
  const { pathname } = useLocation();
  if (pathname === '/auth/recovery') {
    return <ThemeProvider><FeedbackProvider><PasswordRecoveryPage /></FeedbackProvider></ThemeProvider>;
  }
  return <AuthProvider><ThemeProvider><FeedbackProvider><AppContent /></FeedbackProvider></ThemeProvider></AuthProvider>;
}

function App() {
  return <BrowserRouter><AppRoot /></BrowserRouter>;
}

export default App;
