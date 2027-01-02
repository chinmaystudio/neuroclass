import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarClock, CheckCircle2, ClipboardList, Download, FileUp, Paperclip, Pencil, Send, Trash2 } from '../../components/ui/icons-compat';
import { api, formatDateTime, openDownload } from '../lms/api';
import type { Assignment, LanguageId, Submission } from '../lms/types';
import { Badge, Button, Card, EmptyState, ErrorNote, inputClass, Spinner, useAsync } from '../lms/ui';
import { useConfirm } from '../../components/ui';
import { AssignmentDraftQueue } from './draftSaveQueue';

const CodingWorkspace = lazy(() => import('../coding/CodingWorkspace'));
const STATUS: Record<string, { label: string; tone: 'slate' | 'blue' | 'amber' | 'green' | 'purple' | 'red' }> = {
  not_started: { label: 'To do', tone: 'slate' }, draft: { label: 'In progress', tone: 'blue' }, submitted: { label: 'Submitted', tone: 'purple' },
  late: { label: 'Submitted late', tone: 'amber' }, evaluated: { label: 'Being graded', tone: 'purple' }, returned: { label: 'Graded', tone: 'green' }, missing: { label: 'Missing', tone: 'red' },
};

export const StudentAssignmentsPanel: React.FC<{ classroomId: string }> = ({ classroomId }) => {
  const list = useAsync(() => api.get<{ assignments: Assignment[] }>(`classrooms/${classroomId}/assignments`), [classroomId]);
  const [open, setOpen] = useState<string | null>(null);
  if (open) return <StudentAssignmentView assignmentId={open} onBack={() => { setOpen(null); list.reload(); }} />;
  if (list.loading && !list.data) return <Spinner />;
  const items = list.data?.assignments ?? [];
  return (
    <div className="space-y-4">
      <ErrorNote message={list.error} onRetry={list.reload} />
      {items.length === 0 ? <EmptyState icon={<ClipboardList size={36} />} title="No assignments yet" body="Assignments your teacher publishes for this classroom will appear here." /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((a) => {
            const st = STATUS[a.myStatus ?? 'not_started'] ?? STATUS.not_started;
            return (
              <Card key={a.id} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2"><Badge tone={st.tone}>{st.label}</Badge>{a.status === 'closed' && <Badge tone="slate">Closed</Badge>}</div>
                <h4 className="text-lg font-bold">{a.title}</h4>
                {a.description && <p className="line-clamp-2 text-xs text-ink-2">{a.description}</p>}
                <p className="flex items-center gap-1.5 text-xs text-ink-2"><CalendarClock size={12} /> {a.dueAt ? `Due ${formatDateTime(a.dueAt)}` : 'No deadline'} · {a.totalMarks} marks</p>
                {a.mySubmission?.finalScore !== null && a.mySubmission?.finalScore !== undefined && <p className="text-sm font-bold">Marks: {a.mySubmission.finalScore} / {a.totalMarks}</p>}
                <Button variant="student" className="mt-auto" onClick={() => setOpen(a.id)}>{a.mySubmission ? 'Open' : 'Start'}</Button>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

const StudentAssignmentView: React.FC<{ assignmentId: string; onBack: () => void }> = ({ assignmentId, onBack }) => {
  const askConfirm = useConfirm();
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [text, setText] = useState('');
  const [code, setCode] = useState<{ language: LanguageId; source: string } | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { draftQueue, workspaceQueue } = useMemo(() => {
    const notify = (status: 'saving' | 'saved' | 'error', failure?: unknown) => {
      setSaveState(status);
      if (failure) setError((failure as Error).message);
    };
    return {
      draftQueue: new AssignmentDraftQueue<{ textResponse: string; code: { language: LanguageId; source: string } | null }>(
        patch => api.put(`assignments/${assignmentId}/my-submission`, patch), notify,
      ),
      workspaceQueue: new AssignmentDraftQueue<{ language: LanguageId; source: string }>(
        patch => api.put('code/workspace', { assignmentId, ...patch }), notify,
      ),
    };
  }, [assignmentId]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (draftQueue.hasUnsaved() || workspaceQueue.hasUnsaved()) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      // Other internal navigation can unmount us. Best-effort drain the
      // old assignment only; a hard reload is covered by the warning.
      void draftQueue.flush().catch(() => {});
      void workspaceQueue.flush().catch(() => {});
    };
  }, [draftQueue, workspaceQueue]);

  const load = useCallback(async () => {
    const [detail, mine] = await Promise.all([api.get<Assignment>(`assignments/${assignmentId}`), api.get<{ submission: Submission | null }>(`assignments/${assignmentId}/my-submission`)]);
    setAssignment(detail);
    setSubmission(mine.submission);
    setText(mine.submission?.textResponse ?? '');
    let working = mine.submission?.code ?? null;
    if (['coding', 'mixed'].includes(detail.assignmentType)) {
      // Multi-session coding: the working copy is restored from the server.
      const ws = await api.get<{ workspace: { language: LanguageId; source: string } | null }>(`code/workspace/${assignmentId}`).catch(() => ({ workspace: null }));
      if (ws.workspace && mine.submission?.status !== 'draft') working = { language: ws.workspace.language, source: ws.workspace.source };
    }
    setCode(working);
  }, [assignmentId]);

  useEffect(() => { load().catch((e: Error) => setError(e.message)).finally(() => setLoading(false)); }, [load]);

  const editable = assignment?.status === 'published' && (!submission || submission.status === 'draft');
  const canReopen = assignment?.status === 'published' && assignment.allowResubmission && submission && ['submitted', 'late'].includes(submission.status);

  const autosave = (patch: { textResponse?: string; code?: { language: LanguageId; source: string } }) => {
    if (!editable || busy) return;
    draftQueue.enqueue(patch);
  };
  const flushAll = async () => {
    await draftQueue.flush();
    await workspaceQueue.flush();
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const upload = (file: File) => run('upload', async () => { await flushAll(); await api.upload(`assignments/${assignmentId}/my-submission/files`, file, file.name); await load(); });
  const submit = () => run('submit', async () => {
    if (!assignment) return;
    // Send the current snapshot including explicit empty text so clearing an
    // answer can't accidentally submit the previous server-side draft.
    draftQueue.enqueue({
      ...(['text', 'mixed', 'document'].includes(assignment.assignmentType) ? { textResponse: text } : {}),
      ...(['coding', 'mixed'].includes(assignment.assignmentType) ? { code } : {}),
    });
    await flushAll();
    await api.post(`assignments/${assignmentId}/my-submission/submit`);
    await load();
  });

  if (loading) return <Spinner />;
  if (!assignment) return <ErrorNote message={error ?? 'Assignment not found.'} />;
  const type = assignment.assignmentType;
  const st = submission ? STATUS[submission.status] : STATUS.not_started;
  const overdue = assignment.dueAt && new Date(assignment.dueAt) < new Date();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3"><Button variant="ghost" disabled={!!busy} onClick={() => void run('back', async () => { await flushAll(); onBack(); })} icon={<ArrowLeft size={14} />}>Assignments</Button><h3 className="text-xl font-semibold">{assignment.title}</h3><Badge tone={st.tone}>{st.label}</Badge></div>
      <Card className="space-y-3">
        <p className="flex flex-wrap items-center gap-3 text-xs text-ink-2"><span className="flex items-center gap-1"><CalendarClock size={12} /> {assignment.dueAt ? `Due ${formatDateTime(assignment.dueAt)}` : 'No deadline'}</span><span>{assignment.totalMarks} marks</span>{overdue && (assignment.latePolicy.allowLate ? <Badge tone="amber">Late work accepted · −{assignment.latePolicy.penaltyPercentPerDay}%/day</Badge> : <Badge tone="red">Deadline passed</Badge>)}</p>
        {assignment.instructions && <p className="whitespace-pre-wrap text-sm leading-6">{assignment.instructions}</p>}
        {(assignment.attachments ?? []).length > 0 && <div className="space-y-1">{assignment.attachments!.map((f) => <button key={f.id} type="button" onClick={() => void openDownload(`assignments/${assignmentId}/attachments/${f.id}/download`)} className="flex items-center gap-2 text-sm text-primary hover:underline"><Paperclip size={13} /> {f.name}</button>)}</div>}
      </Card>

      {submission?.status === 'returned' && (
        <Card className="space-y-2 border-success/30 bg-success-bg">
          <p className="flex items-center gap-2 text-sm font-bold text-success-ink"><CheckCircle2 size={16} /> Graded: {submission.finalScore} / {assignment.totalMarks}{submission.penaltyPercent ? ` (late penalty −${submission.penaltyPercent}%)` : ''}</p>
          {submission.feedback && <p className="whitespace-pre-wrap text-sm">{submission.feedback}</p>}
        </Card>
      )}

      <ErrorNote message={error} />

      {['text', 'mixed', 'document'].includes(type) && (
        <Card className="space-y-2">
          <p className="text-meta font-bold text-ink-2">{type === 'document' ? 'Notes for your teacher (optional)' : 'Your answer'}</p>
          <textarea rows={type === 'document' ? 3 : 10} disabled={!editable || !!busy} value={text} onChange={(e) => { setText(e.target.value); autosave({ textResponse: e.target.value }); }} className={inputClass} placeholder="Write here. Your work saves automatically." />
        </Card>
      )}

      {['file', 'document', 'mixed'].includes(type) && (
        <Card className="space-y-2">
          <p className="text-meta font-bold text-ink-2">Files · {assignment.acceptedFileTypes.map((e) => `.${e}`).join(', ')} · up to {assignment.maxFileSizeMb} MB each, {assignment.maxFiles} max</p>
          {(submission?.files ?? []).map((f) => (
            <div key={f.id} className="flex items-center gap-2 rounded-button border border-line px-3 py-2 text-sm "><Paperclip size={13} /><span className="flex-1 truncate">{f.name}</span><span className="text-xs text-ink-2">{Math.round(f.size / 1024)} KB</span>
              <button type="button" aria-label="Download" onClick={() => void openDownload(`assignments/${assignmentId}/my-submission/files/${f.id}/download`)} className="p-1 text-ink-2 hover:text-primary"><Download size={14} /></button>
              {editable && <button type="button" disabled={!!busy} aria-label="Remove" onClick={() => void run('del', async () => { await flushAll(); await api.del(`assignments/${assignmentId}/my-submission/files/${f.id}`); await load(); })} className="p-1 text-ink-2 hover:text-danger-ink"><Trash2 size={14} /></button>}
            </div>
          ))}
          {editable && (submission?.files.length ?? 0) < assignment.maxFiles && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-button border border-dashed border-line px-4 py-3 text-xs font-bold text-ink-2 ">{busy === 'upload' ? 'Uploading…' : <><FileUp size={14} /> Upload a file</>}
              <input type="file" disabled={!!busy} className="sr-only" accept={assignment.acceptedFileTypes.map((e) => `.${e}`).join(',')} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
            </label>
          )}
        </Card>
      )}

      {['coding', 'mixed'].includes(type) && assignment.coding && (
        <div className="h-[70vh] min-h-[520px]">
          <Suspense fallback={<Spinner label="Loading the coding workspace…" />}>
            <CodingWorkspace
              mode="assignment"
              languages={assignment.coding.languages}
              starterCode={assignment.coding.starterCode}
              value={code}
              onChange={(v) => { if (busy) return; setCode(v); if (editable) autosave({ code: v }); else if (canReopen) workspaceQueue.enqueue(v); }}
              runContext={{ contextType: 'assignment', contextId: assignmentId }}
              sampleTestCases={(assignment.testCases ?? []).map((t) => ({ input: t.input, expectedOutput: t.expectedOutput }))}
              readOnly={!!busy || (!editable && !canReopen)}
              saveState={saveState}
            />
          </Suspense>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {saveState !== 'idle' && editable && <span className="text-meta font-bold text-ink-2">{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Draft saved' : 'Not saved'}</span>}
        {saveState === 'error' && <Button variant="secondary" disabled={!!busy} onClick={() => void run('retry', flushAll)}>Retry save</Button>}
        {canReopen && <Button variant="secondary" disabled={!!busy} loading={busy === 'reopen'} onClick={() => void run('reopen', async () => { await flushAll(); const reopened = await api.post<{ submission: Submission | null }>(`assignments/${assignmentId}/my-submission/reopen`); setSubmission(reopened.submission); if (code) { draftQueue.enqueue({ code }); await draftQueue.flush(); } await load(); })} icon={<Pencil size={14} />}>Edit submission</Button>}
        {editable && <Button variant="student" disabled={!!busy} loading={busy === 'submit'} onClick={async () => { if (await askConfirm({ title: 'Submit your work?', body: assignment.allowResubmission ? 'You can still edit it until your teacher grades it.' : 'You won’t be able to change it after submitting.', confirmLabel: 'Submit' })) void submit(); }} icon={<Send size={14} />}>{submission?.revision ? 'Resubmit' : 'Submit'}</Button>}
      </div>
      {submission?.submittedAt && <p className="text-right text-xs text-ink-2">Last submitted {formatDateTime(submission.submittedAt)}{submission.isLate ? ' (late)' : ''}</p>}
    </div>
  );
};
