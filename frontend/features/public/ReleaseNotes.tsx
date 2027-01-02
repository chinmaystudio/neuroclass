import React from 'react';
import { Link } from 'react-router-dom';
import { Button, buttonClasses } from '../../components/ui';
import { PublicPage, Prose } from './PublicLayout';
import { usePageMeta } from './usePageMeta';

const releaseId = '2027-01-02-web';
const seenKey = 'neuroclass:release-note:' + releaseId;
const highlights = [
  'More reliable answer saving, submission receipts and grading recovery.',
  'Teacher-controlled fullscreen exit actions, question variants and improved exam integrity controls.',
  'Flexible AI-assisted question drafting, plus a free practice question builder.',
];

export function ReleaseNotice({ pathname }: { pathname: string }) {
  const [dismissed, setDismissed] = React.useState(() => {
    try { return localStorage.getItem(seenKey) === 'seen'; } catch { return false; }
  });
  // Never overlay an active exam, sign-in/consent, attendance or an editor.
  if (dismissed || !['/', '/teacher', '/teacher/', '/teacher/dashboard', '/student', '/student/', '/student/dashboard'].includes(pathname)) return null;
  const close = () => {
    setDismissed(true);
    try { localStorage.setItem(seenKey, 'seen'); } catch { /* session-only dismissal */ }
  };
  return <aside aria-labelledby="nc-release-title" className="fixed bottom-4 right-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-card border border-line bg-surface p-4 shadow-dialog sm:bottom-6 sm:right-6">
    <p className="text-support font-semibold text-primary">JANUARY 2027 UPDATE</p>
    <h2 id="nc-release-title" className="mt-1 text-card text-ink">What's new in NeuroClass</h2>
    <p className="mt-2 text-body text-ink-2">Safer exams, improved answer recovery and flexible test creation.</p>
    <div className="mt-3 flex flex-wrap gap-2"><Link to="/release-notes" onClick={close} className={buttonClasses('primary')}>View release notes</Link><Button variant="text" onClick={close}>Dismiss</Button></div>
  </aside>;
}

export function ReleaseNotesPage() {
  usePageMeta({title:'Release notes',description:'NeuroClass January 2027 web release notes and feature availability.',path:'/release-notes',noindex:true});
  return <PublicPage title="What's new in NeuroClass" intro="January 2, 2027 • Web update"><Prose>
    <h2>Assessments and test creation</h2>
    <ul>{highlights.map((item) => <li key={item}>{item}</li>)}</ul>
    <p>AI suggestions are editable and should be reviewed by the teacher. Hosted and on-device model availability varies by provider, quota and device; the practice builder does not use an AI service.</p>
    <h2>Availability</h2>
    <p>The new Windows desktop offline exam package is not included in this release. Desktop-only exam modes remain disabled until qualification. Google Classroom import is still undergoing provider verification; invitations are not enabled. Follow the official download page for verified Android availability.</p>
    <p><Link to="/download">Mobile app availability</Link> · <Link to="/help">Help and guides</Link></p>
  </Prose></PublicPage>;
}
