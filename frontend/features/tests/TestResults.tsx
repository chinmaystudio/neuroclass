import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BarChart3, CheckCircle2, Eye, EyeOff, Radio, ShieldAlert, Users, Wifi, WifiOff } from '../../components/ui/icons-compat';
import { api, formatDateTime } from '../lms/api';
import { Badge, Button, Card, EmptyState, ErrorNote, Spinner, useAsync, AVAILABILITY_BADGE } from '../lms/ui';
import { AttemptReview } from './AttemptReview';
import { cn } from '../../lib/utils';
import { createMonitorPoller, initialMonitorSnapshot } from './monitorPolling';

export const TestResults: React.FC<{ testId: string; onBack: () => void; initialView?: 'results' | 'monitor' }> = ({ testId, onBack, initialView = 'results' }) => {
  const [view, setView] = useState<'results' | 'monitor'>(initialView);
  const results = useAsync(() => api.get<any>(`tests/${testId}/results`), [testId]);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<any>(null);
  const [comparing, setComparing] = useState(false);
  const compare = async (q: any) => {
    setComparing(true); setError(null); setReport(null);
    try {
      const result = await api.get<any>('tests/'+testId+'/similarity/'+q.questionId, undefined, 'no-store');
      setReport({ ...result, testId, prompt:q.prompt });
    } catch (err) { setError((err as Error).message); }
    finally { setComparing(false); }
  };
  const data = results.data;
  // Older servers counted provisional zeroes in averages. Suppress those
  // statistics until the server returns fully evaluated-attempt aggregates.
  const metricsFinal = data?.metrics?.gradedCount != null || !data?.metrics?.pendingManualReview;
  const average = metricsFinal ? data?.metrics?.average : null;
  const passRate = metricsFinal ? data?.metrics?.passRate : null;

  const release = async (released: boolean) => {
    setError(null);
    try { await api.post(`tests/${testId}/release-results`, { released }); results.reload(); } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" onClick={onBack} icon={<ArrowLeft size={14} />}>Tests</Button>
        <h3 className="text-xl font-semibold">{data?.test?.title ?? 'Results'}</h3>
        {data?.test && <Badge tone={AVAILABILITY_BADGE[data.test.availability]?.tone}>{AVAILABILITY_BADGE[data.test.availability]?.label}</Badge>}
        <div className="ml-auto flex gap-2">
          <Button variant={view === 'monitor' ? 'primary' : 'secondary'} onClick={() => setView('monitor')} icon={<Radio size={14} />}>Live monitor</Button>
          <Button variant={view === 'results' ? 'primary' : 'secondary'} onClick={() => { setView('results'); results.reload(); }} icon={<BarChart3 size={14} />}>Results</Button>
        </div>
      </div>
      <ErrorNote message={error || results.error} onRetry={results.error ? results.reload : undefined} />

      {view === 'monitor' ? <LiveMonitor key={testId} testId={testId} onReview={setReviewing} /> : results.loading && !data ? <Spinner /> : data?.metrics && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Metric label="Enrolled" value={data.metrics.enrolled} />
            <Metric label="Submitted" value={data.metrics.submitted} />
            <Metric label="In progress" value={data.metrics.inProgress} />
            <Metric label="Needs grading" value={data.metrics.pendingManualReview} tone={data.metrics.pendingManualReview ? 'amber' : undefined} />
            <Metric label="Average" value={average == null ? "—" : `${average}%`} />
            <Metric label="Pass rate" value={passRate == null ? "—" : `${passRate}%`} />
          </div>
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold">{data.test.resultsReleased ? 'Results are visible to students' : 'Results are hidden from students'}</p>
              <p className="text-xs text-ink-2">{data.metrics.pendingManualReview ? `Grade ${data.metrics.pendingManualReview} attempt(s) first — only fully evaluated attempts are shown to students.` : 'Students only see fully evaluated attempts.'}</p>
            </div>
            <Button variant={data.test.resultsReleased ? 'secondary' : 'primary'} onClick={() => void release(!data.test.resultsReleased)} icon={data.test.resultsReleased ? <EyeOff size={14} /> : <Eye size={14} />}>{data.test.resultsReleased ? 'Hide results' : 'Release results'}</Button>
          </Card>
          {data.attempts.length === 0 ? <EmptyState icon={<Users size={32} />} title="No attempts yet" body="Results appear here as students submit." /> : (
            <Card className="overflow-x-auto p-0 sm:p-0">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-meta text-ink-2"><tr className="border-b border-line "><th className="px-5 py-3">Student</th><th>Status</th><th>Score</th><th>Integrity</th><th>Warnings</th><th>Identity</th><th>Submitted</th><th /></tr></thead>
                <tbody>
                  {data.attempts.map((a: any) => (
                    <tr key={a.id} className="border-b border-line last:border-0 ">
                      <td className="px-5 py-3"><p className="font-bold">{a.student.name}</p><p className="text-xs text-ink-2">{a.student.rollNumber ? `Roll ${a.student.rollNumber}` : a.student.email}</p></td>
                      <td><Badge tone={a.status === 'evaluated' ? 'green' : ['submitted', 'auto_submitted'].includes(a.status) ? 'amber' : 'blue'}>{a.status === 'submitted' || a.status === 'auto_submitted' ? a.gradingState === 'queued' ? 'grading queued' : a.gradingState === 'attention' ? 'retry limit reached' : 'needs grading' : a.status.replace('_', ' ')}</Badge></td>
                      <td className="font-bold">{a.status === 'evaluated' ? <>{a.score ?? '—'}{a.maxScore ? ` / ${a.maxScore}` : ''} <span className="text-xs font-normal text-ink-2">{a.percentage != null ? `${a.percentage}%` : ''}</span></> : ['submitted', 'auto_submitted', 'flagged'].includes(a.status) ? <span className="text-xs text-ink-2">Not final</span> : '—'}</td>
                      <td><span className={cn('font-bold', (a.integrityScore ?? 100) < 60 ? 'text-danger-ink' : (a.integrityScore ?? 100) < 85 ? 'text-warning-ink' : 'text-success-ink')}>{a.integrityScore ?? 100}</span></td>
                      <td>{a.warningCount}</td>
                      <td className="text-xs">{a.identityStatus.replace('_', ' ')}</td>
                      <td className="text-xs text-ink-2">{formatDateTime(a.submittedAt)}{a.submissionSource === 'fullscreen_exit' ? ' (auto-submitted on fullscreen exit)' : a.submissionSource === 'timeout' ? ' · timed out' : ''}</td>
                      <td className="pr-5 text-right"><Button size="sm" variant="secondary" onClick={() => setReviewing(a.id)}>Review</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          {data.metrics.submitted > 1 && data.perQuestion.some((q:any)=>q.type==='coding') && <Card className="space-y-3">
            <h4 className="font-semibold">Code similarity review</h4>
            <p className="text-xs text-ink-2">Compares token sequences in submitted answers to the same task. Excludes starter sequences and very short answers. Common solutions can look alike. Ask students to explain their code before making any decision. Marks do not change.</p>
            {data.perQuestion.filter((q:any)=>q.type==='coding').map((q:any)=>
              <Button key={q.questionId} size="sm" variant="secondary" disabled={comparing} onClick={()=>void compare(q)}>Compare Q{q.position+1}</Button>)}
            {report?.testId===testId && <div className="space-y-2 text-sm">
              <p>{report.prompt} · {report.compared} eligible submissions · {report.pairs.length} matches for review</p>
              <p className="text-xs text-ink-2">Up to 150 recent attempts and 30 pairs. Each comparison uses at most 32,000 characters and 1,200 distinct sequences. {report.limited && 'Results are truncated.'}</p>
              {report.pairs.map((p:any)=><div key={p.left+p.right} className="space-y-2 border-t border-line py-2">
                <p>{p.score}% sequence overlap · {p.language} · matching lines {p.matches.map(([a,b]:number[])=>a+' / '+b).join(', ')}</p>
                {[p.left,p.right].map((id:string,k:number)=><Button key={id} size="sm" variant="secondary" onClick={()=>setReviewing(id)}>
                  {data.attempts.find((a:any)=>a.id===id)?.student?.name ?? 'Review'} · revision {p.revisions[k]} · {formatDateTime(p.savedAt[k])}
                </Button>)}
              </div>)}
            </div>}
          </Card>}
          {data.perQuestion.length > 0 && data.metrics.submitted > 0 && (
            <Card className="space-y-3">
              <p className="text-meta font-bold text-ink-2">Question performance</p>
              {data.perQuestion.map((q: any) => (
                <div key={q.questionId} className="grid grid-cols-[40px_1fr_120px] items-center gap-3 text-sm">
                  <span className="font-semibold text-ink-2">Q{q.position + 1}</span>
                  <span className="truncate" title={q.prompt}>{q.prompt}</span>
                  {!metricsFinal || q.averagePercent == null ? <span className="text-right text-xs text-ink-2">Not graded</span> : <div className="flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full bg-line-2 "><div className={cn('h-full rounded-full', q.averagePercent < 40 ? 'bg-danger' : q.averagePercent < 70 ? 'bg-warning' : 'bg-success')} style={{ width: `${Math.min(100, q.averagePercent)}%` }} /></div><span className="w-10 text-right text-xs font-bold">{q.averagePercent}%</span></div>}
                </div>
              ))}
            </Card>
          )}
        </>
      )}
      {reviewing && <AttemptReview attemptId={reviewing} onClose={(changed) => { setReviewing(null); if (changed) results.reload(); }} />}
    </div>
  );
};

/** Polls every 10 s. Shows only attempts for this teacher’s test (enforced server-side). */
const LiveMonitor: React.FC<{ testId: string; onReview: (attemptId: string) => void }> = ({ testId, onReview }) => {
  const [monitor, setMonitor] = useState(() => initialMonitorSnapshot<{ attempts: any[] }>());
  const poller = useRef<ReturnType<typeof createMonitorPoller<{ attempts: any[] }>> | null>(null);
  useEffect(() => {
    const activePoller = createMonitorPoller(async (signal) => {
      const data = await api.get<{ attempts: any[] }>(`tests/${testId}/monitor`, signal, 'no-store');
      if (!data || !Array.isArray(data.attempts)) throw new Error('The live monitor returned an invalid response.');
      return data;
    }, setMonitor, { visible: () => !document.hidden });
    poller.current = activePoller;
    const refresh = () => activePoller.visibilityChanged();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    void activePoller.refresh();
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      activePoller.stop();
      poller.current = null;
    };
  }, [testId]);
  const refresh = () => { void poller.current?.refresh(); };
  const [moveError, setMoveError] = useState('');
  const move = async (a: any, approve: boolean) => {
    try {
      setMoveError('');
      await api.post('attempts/' + a.id + '/transfer', { code: a.transfer, approve });
      refresh();
    } catch (err) { setMoveError((err as Error).message); }
  };
  const attempts = monitor.data?.attempts;
  const active = attempts?.filter((a: any) => ['calibrating', 'in_progress'].includes(a.status));
  const stale = Boolean(monitor.error || (monitor.lastUpdated !== null && Date.now() - monitor.lastUpdated > 20_000));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status" aria-live="polite" className="space-y-1">
          <p className="text-xs text-ink-2">
            {active ? `${active.length} student(s) ${stale ? 'were active at the last confirmed update' : 'currently in the exam'}` : 'Live count unavailable'}
          </p>
          <p className={cn('text-xs', stale ? 'font-bold text-warning-ink' : 'text-ink-2')}>
            {monitor.lastUpdated !== null ? `Last confirmed update: ${new Date(monitor.lastUpdated).toLocaleTimeString()}` : 'No confirmed update yet'}
            {stale ? ' · Stale data' : ''}{monitor.loading ? ' · Refreshing…' : ' · Refreshes every 10 seconds while visible'}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={refresh} disabled={monitor.loading}>Refresh now</Button>
      </div>
      <ErrorNote message={moveError} />
      <ErrorNote message={monitor.error ? `${monitor.error} ${attempts ? 'Showing the last confirmed snapshot.' : 'The number of active students is unknown.'}` : null} onRetry={refresh} />
      {!attempts ? (monitor.loading ? <Spinner label="Connecting to live exam." /> : <EmptyState icon={<WifiOff size={32} />} title="Live monitor unavailable" body="Refresh to reconnect. Student activity cannot be determined from this response." />) : attempts.length === 0 ? <EmptyState icon={<Radio size={32} />} title={stale ? 'Last confirmed snapshot had no attempts' : 'Nobody has started yet'} /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {attempts.map((a: any) => (
            <Card key={a.id} className={cn('space-y-3', a.escalated && 'border-danger bg-danger-bg', a.riskLevel === 'high' && 'border-danger')}>
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-bold">{a.student.name}</p><p className="text-xs text-ink-2">{a.student.rollNumber ? `Roll ${a.student.rollNumber}` : ''}</p></div>
                {['calibrating', 'in_progress'].includes(a.status) ? (a.online ? <Badge tone="green"><Wifi size={11} /> online</Badge> : <Badge tone="amber"><WifiOff size={11} /> no signal</Badge>) : <Badge tone="slate"><CheckCircle2 size={11} /> {a.status.replace('_', ' ')}</Badge>}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <span>Camera: <b className={a.cameraStatus === 'active' ? 'text-success-ink' : a.cameraStatus === 'not_required' ? '' : 'text-danger-ink'}>{a.cameraStatus.replace('_', ' ')}</b></span>
                <span>Identity: <b>{a.identityStatus.replace('_', ' ')}</b></span>
                <span>Warnings: <b className={a.warningCount ? 'text-warning-ink' : ''}>{a.warningCount}</b></span>
                <span>Integrity: <b>{a.integrityScore ?? 100}</b></span>
                {a.remainingSeconds !== null && <span className="col-span-2">Time left: <b>{Math.floor(a.remainingSeconds / 60)}m {a.remainingSeconds % 60}s</b></span>}
              </div>
              <p className="text-xs text-ink-2">{a.watermark && 'Paper ' + a.watermark + ' · '}
                {a.progress && a.progress.saved + '/' + a.questionCount + ' saved · '}
                Last save {a.progress?.lastSave ? new Date(a.progress.lastSave).toLocaleTimeString() : 'unconfirmed'} ·
                Heartbeat {a.lastHeartbeat ? new Date(a.lastHeartbeat).toLocaleTimeString() : 'unknown'}</p>
              {a.transfer && <div className="space-y-2 text-sm"><p>Verify code <b>{a.transfer.slice(0,8).toUpperCase()}</b> with the student before moving this exam. Unsaved work stays on the old device.</p>
                <Button size="sm" disabled={stale} onClick={() => void move(a,true)}>Approve transfer</Button>
                <Button size="sm" variant="secondary" disabled={stale} onClick={() => void move(a,false)}>Decline</Button>
              </div>}
              {a.lastEvent && <p className="text-meta text-ink-2">Last signal: {a.lastEvent.event_type.replace(/_/g, ' ')} · {new Date(a.lastEvent.occurred_at).toLocaleTimeString()}</p>}
              {a.escalated && <p className="flex items-center gap-1 text-xs font-bold text-danger-ink"><ShieldAlert size={13} /> Repeated warnings — review recommended</p>}
              <Button size="sm" variant="secondary" onClick={() => onReview(a.id)}>Open timeline</Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

const Metric: React.FC<{ label: string; value: React.ReactNode; tone?: 'amber' }> = ({ label, value, tone }) => (
  <div className={cn('rounded-card border border-line bg-surface p-4 ', tone === 'amber' && 'border-warning')}><p className="text-meta font-bold text-ink-2">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>
);
