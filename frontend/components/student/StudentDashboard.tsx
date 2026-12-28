import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { EnrolledClasses } from './EnrolledClasses';
import { JoinClassWizard } from './JoinClassWizard';
import { StudentTestsPanel } from '../../features/tests/StudentTestsPanel';
import { StudentOverview } from './StudentOverview';
import { StudentPerformance } from './StudentPerformance';
import { StudentHistory } from './StudentHistory';
import { StudentSettings } from './StudentSettings';
import { IntegrationsPage } from '../../features/integrations/IntegrationsPage';
import { ProjectAdvisor } from './ProjectAdvisor';
import { ClassroomLearningBot } from './ClassroomLearningBot';
import { StudentAttendanceModal } from './StudentAttendanceModal';
import { supabase } from '../../database/supabase';
import { useAuth } from '../../context/AuthContext';
import { fetchActiveAttendance, type AttendanceSession } from './attendancePolling';
import { useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, BookOpen, Clock, FileText, LayoutDashboard, Lightbulb, MessageCircle, Settings } from '../ui/icons-compat';
import { Button, buttonClasses, Modal, PageHeader, Spinner, type NavSectionDef } from '../ui';
import { RoleShell, PageBody } from '../../features/shell/RoleShell';

type Section = 'dashboard' | 'classes' | 'tests' | 'performance' | 'history' | 'project-advisor' | 'learning-bot' | 'settings' | 'integrations';
const SECTIONS: Section[] = ['dashboard', 'classes', 'tests', 'performance', 'history', 'project-advisor', 'learning-bot', 'settings', 'integrations'];

// The secure exam is code-split: it pulls in the camera/vision and IDE bundles.
const SecureExam = lazy(() => import('../../features/exam/SecureExam'));

export const StudentDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const rawSection = location.pathname.split('/')[2] as Section;
  const activeSection: Section = SECTIONS.includes(rawSection) ? rawSection : 'dashboard';
  const setActiveSection = (next: string) => navigate(`/student/${next === 'dashboard' ? '' : next}${location.search}`);
  const [isJoinWizardOpen, setJoinWizardOpen] = useState(false);
  const [activeTestId, setActiveTestId] = useState<string | null>(null);
  const [attendanceAlert, setAttendanceAlert] = useState<{ sessionId: string; classroomId: string; classroomName: string; sessionCode?: string; radiusMeters?: number } | null>(null);
  const [isAttendancePortalOpen, setIsAttendancePortalOpen] = useState(false);
  const [attendancePortal, setAttendancePortal] = useState<{ sessionId: string; classroomId: string; classroomName: string; sessionCode?: string; radiusMeters?: number } | null>(null);
  const { user } = useAuth();
  const [secureExamActive, setSecureExamActive] = useState(() => document.documentElement.dataset.neuroclassExamActive === 'true');
  const attendancePaused = Boolean(activeTestId) || secureExamActive;
  const [attendanceHandoffError, setAttendanceHandoffError] = useState<string | null>(null);
  const [handoffRetry, setHandoffRetry] = useState(0);
  const [enrollmentRevision, setEnrollmentRevision] = useState(0);
  const dismissedSessions = useRef(new Set<string>());

  useEffect(() => {
    const sync = () => setSecureExamActive(document.documentElement.dataset.neuroclassExamActive === 'true');
    sync();
    document.addEventListener('neuroclass:exam-state', sync);
    return () => document.removeEventListener('neuroclass:exam-state', sync);
  }, []);

  useEffect(() => {
    dismissedSessions.current.clear();
    setAttendanceAlert(null);
    setAttendancePortal(null);
    setIsAttendancePortalOpen(false);
  }, [user?.id]);

  const handoffParams = new URLSearchParams(location.search);
  const handoffClassroomId = handoffParams.get('attendance') === '1' ? handoffParams.get('classroomId') : null;
  const returnTo = handoffParams.get('return_to');
  const hasReturnToApp = returnTo?.startsWith('neuroclass://attendance-return') === true;

  // Explicit mobile handoff: report failures and allow the student to retry.
  useEffect(() => {
    if (!user?.id || !handoffClassroomId || attendancePaused) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12_000);
    let mounted = true;
    setAttendanceHandoffError(null);
    void (async () => {
      try {
        const [{ data: authData }, { data: classroom }] = await Promise.all([
          supabase.auth.getSession(),
          supabase.from('classrooms').select('name').eq('id', handoffClassroomId).maybeSingle(),
        ]);
        const token = authData.session?.access_token;
        if (!token) throw new Error('Sign in again to mark attendance.');
        if (!mounted) return;
        if (controller.signal.aborted) throw new Error('Attendance request timed out.');
        const session = await fetchActiveAttendance(handoffClassroomId, token, controller.signal);
        if (!mounted) return;
        if (!session) throw new Error('No active attendance session.');
        setAttendancePortal({ sessionId: session.id, classroomId: handoffClassroomId, classroomName: classroom?.name || 'your classroom', sessionCode: session.session_code, radiusMeters: session.radius_meters });
        dismissedSessions.current.add(session.id);
        setIsAttendancePortalOpen(true);
      } catch {
        if (mounted) setAttendanceHandoffError('Unable to open attendance. Check your connection or ask your teacher to confirm attendance is open.');
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      mounted = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [handoffClassroomId, user?.id, attendancePaused, handoffRetry]);

  // No attendance polling or interruptions during a secure exam.
  // Sequential scheduling avoids overlapping polls and bounds API fan-out.
  useEffect(() => {
    if (!user?.id || attendancePaused) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let pollTimer: number | null = null;
    let request: AbortController | null = null;
    let cancelled = false;
    let running = false;
    let classroomMap = new Map<string, string>();
    const isPaused = () => cancelled || document.documentElement.dataset.neuroclassExamActive === 'true';
    const alertFor = (session: AttendanceSession, classroomId: string) => {
      if (isPaused() || dismissedSessions.current.has(session.id)) return;
      setAttendanceAlert(current => current?.sessionId === session.id ? current : {
        sessionId: session.id,
        classroomId,
        classroomName: classroomMap.get(classroomId) || 'your classroom',
        sessionCode: session.session_code,
        radiusMeters: session.radius_meters,
      });
    };
    const schedule = () => {
      if (!isPaused()) pollTimer = window.setTimeout(() => void poll(), 15_000);
    };
    const poll = async () => {
      if (isPaused() || running) return;
      running = true;
      request = new AbortController();
      const signal = request.signal;
      const timeout = window.setTimeout(() => request?.abort(), 12_000);
      try {
        if (!classroomMap.size) {
          const { data: enrollments, error } = await supabase
            .from('students')
            .select('classroom_id')
            .eq('user_id', user.id)
            .limit(100)
            .abortSignal(signal);
          if (error) throw error;
          if (isPaused() || signal.aborted) return;
          const ids = [...new Set((enrollments || []).map(enrollment => enrollment.classroom_id).filter(Boolean))] as string[];
          if (!ids.length) return;
          const { data: classrooms } = await supabase.from('classrooms').select('id,name').in('id', ids).limit(100).abortSignal(signal);
          if (isPaused() || signal.aborted) return;
          classroomMap = new Map(ids.map(id => [id, 'your classroom']));
          for (const classroom of classrooms || []) classroomMap.set(classroom.id, classroom.name || 'your classroom');
          if (!channel) {
            channel = supabase
              .channel('student-attendance-announcements-' + user.id)
              .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'attendance_session_announcements' }, payload => {
                const announcement = payload.new;
                if (announcement.event_type !== 'attendance_started' || !classroomMap.has(announcement.classroom_id)) return;
                alertFor({ id: announcement.attendance_session_id, session_code: announcement.session_code, radius_meters: announcement.radius_meters }, announcement.classroom_id);
              })
              .subscribe();
          }
        }
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token || isPaused() || signal.aborted) return;
        const ids = [...classroomMap.keys()];
        for (let offset = 0; offset < ids.length && !signal.aborted && !isPaused(); offset += 4) {
          const batch = ids.slice(offset, offset + 4);
          const results = await Promise.allSettled(batch.map(id => fetchActiveAttendance(id, session.access_token, signal)));
          const first = results.findIndex(result => result.status === 'fulfilled' && result.value && !dismissedSessions.current.has(result.value.id));
          if (first >= 0) {
            const result = results[first];
            if (result.status === 'fulfilled' && result.value && !signal.aborted) alertFor(result.value, batch[first]);
            break;
          }
        }
      } catch {
        // Background network, auth and enrollment errors are retried safely.
      } finally {
        window.clearTimeout(timeout);
        request = null;
        running = false;
        schedule();
      }
    };
    const onFocus = () => {
      if (isPaused() || running) return;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      void poll();
    };
    void poll();
    window.addEventListener('online', onFocus);
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      request?.abort();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      window.removeEventListener('online', onFocus);
      window.removeEventListener('focus', onFocus);
      if (channel) void supabase.removeChannel(channel).catch(() => undefined);
    };
  }, [user?.id, attendancePaused, enrollmentRevision]);

  useEffect(() => {
    if (!attendancePaused) return;
    setAttendanceAlert(null);
    setAttendancePortal(null);
    setIsAttendancePortalOpen(false);
  }, [attendancePaused]);

  const dismissAttendance = () => {
    if (attendanceAlert) dismissedSessions.current.add(attendanceAlert.sessionId);
    setAttendanceAlert(null);
  };

  const renderContent = () => {
    switch (activeSection) {
      case 'dashboard':
        return (
          <StudentOverview
            onNavigate={(section) => setActiveSection(section)}
            onJoinClick={() => setJoinWizardOpen(true)}
            onStartTest={(testId) => setActiveTestId(testId)}
          />
        );
      case 'classes':
        return <EnrolledClasses onJoinClick={() => setJoinWizardOpen(true)} onStartTest={(testId) => setActiveTestId(testId)} />;
      case 'tests':
        return (
          <PageBody>
            <PageHeader title="Tests" description="Tests from every classroom you have joined. Only tests your teachers have published appear here." />
            <div className="mt-6"><StudentTestsPanel /></div>
          </PageBody>
        );
      case 'performance':
        return <StudentPerformance />;
      case 'history':
        return <StudentHistory />;
      case 'project-advisor':
        return <ProjectAdvisor />;
      case 'learning-bot':
        return <ClassroomLearningBot />;
      case 'settings':
        return <StudentSettings onRegisterFaceClick={() => setJoinWizardOpen(true)} />;
      case 'integrations':
        return <IntegrationsPage />;
      default:
        return (
          <StudentOverview
            onNavigate={(section) => setActiveSection(section)}
            onJoinClick={() => setJoinWizardOpen(true)}
            onStartTest={(testId) => setActiveTestId(testId)}
          />
        );
    }
  };

  const sections: NavSectionDef[] = [
    {
      id: 'learn',
      items: [
        { id: 'dashboard', label: 'Home', icon: <LayoutDashboard size={20} />, href: '/student' },
        { id: 'classes', label: 'Classes', icon: <BookOpen size={20} />, href: '/student/classes' },
        { id: 'tests', label: 'Tests', icon: <FileText size={20} />, href: '/student/tests' },
        { id: 'performance', label: 'Performance', icon: <BarChart3 size={20} />, href: '/student/performance' },
        { id: 'history', label: 'History', icon: <Clock size={20} />, href: '/student/history' },
      ],
    },
    {
      id: 'help',
      label: 'Study help',
      items: [
        { id: 'project-advisor', label: 'Project advisor', icon: <Lightbulb size={20} />, href: '/student/project-advisor' },
        { id: 'learning-bot', label: 'Class assistant', icon: <MessageCircle size={20} />, href: '/student/learning-bot' },
      ],
    },
    { id: 'account', items: [{ id: 'settings', label: 'Settings', icon: <Settings size={20} />, href: '/student/settings' }] },
  ];

  return (
    <RoleShell roleLabel="Student" sections={sections} activeId={activeSection} onNavigate={setActiveSection} onOpenSettings={() => setActiveSection('settings')} hideReportContact={attendancePaused}>
      {hasReturnToApp && (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 lg:px-8">
          <a href={returnTo!} className={buttonClasses('outline', 'sm')}>Return to the NeuroClass app</a>
        </div>
      )}
      {attendanceHandoffError && !attendancePaused && (
        <div role="alert" className="mx-auto max-w-6xl px-4 pt-4 text-sm text-danger sm:px-6 lg:px-8">
          {attendanceHandoffError} <Button variant="text" onClick={() => setHandoffRetry(value => value + 1)}>Retry attendance</Button>
        </div>
      )}
      {renderContent()}

      <Modal
        open={Boolean(attendanceAlert) && !attendancePaused}
        onClose={dismissAttendance}
        title="Your teacher started attendance"
        description={attendanceAlert ? <>Confirm you're present for <strong className="font-semibold text-ink">{attendanceAlert.classroomName}</strong>. You'll need to allow location access and complete Face ID on this device.</> : undefined}
        footer={
          <>
            <Button variant="text" onClick={dismissAttendance}>Later</Button>
            <Button onClick={() => { setAttendancePortal(attendanceAlert); setIsAttendancePortalOpen(true); dismissAttendance(); }}>Mark attendance</Button>
          </>
        }
      >
        {attendanceAlert?.sessionCode && <p className="text-support text-ink-2">Session code <span className="font-mono font-semibold text-ink">{attendanceAlert.sessionCode}</span></p>}
      </Modal>

      {!attendancePaused && isAttendancePortalOpen && attendancePortal && (
        <StudentAttendanceModal
          isOpen={isAttendancePortalOpen}
          classroomId={attendancePortal.classroomId}
          classroomName={attendancePortal.classroomName}
          sessionId={attendancePortal.sessionId}
          sessionCode={attendancePortal.sessionCode}
          radiusMeters={attendancePortal.radiusMeters}
          onClose={() => { setIsAttendancePortalOpen(false); setAttendancePortal(null); }}
          onSuccess={() => { setIsAttendancePortalOpen(false); setAttendancePortal(null); }}
        />
      )}

      <JoinClassWizard
        isOpen={isJoinWizardOpen}
        onClose={() => setJoinWizardOpen(false)}
        onSuccess={() => { setEnrollmentRevision(value => value + 1); setActiveSection('classes'); }}
      />

      {activeTestId && (
        <Suspense fallback={<div className="fixed inset-0 z-[200] flex items-center justify-center bg-canvas"><Spinner label="Opening the test." /></div>}>
          <SecureExam
            testId={activeTestId}
            onExit={() => {
              setActiveTestId(null);
              setActiveSection('tests');
            }}
          />
        </Suspense>
      )}
    </RoleShell>
  );
};
