import React from 'react';
import { Link } from 'react-router-dom';
import { SITE } from '../../config/site';
import { PublicPage, Prose } from './PublicLayout';
import { usePageMeta } from './usePageMeta';
import { privacySections } from './privacyNotice';
import { termsSections } from './serviceTerms';

export type PolicySection = {
  id: string;
  title: string;
  paragraphs: string[];
  steps?: string[];
};
type DocumentProps = {
  kind: 'privacy' | 'terms';
  title: string;
  intro: string;
  description: string;
  summary: string[];
  sections: PolicySection[];
};
const date = new Date(SITE.legalUpdated+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});

function PolicyDocument({kind,title,intro,description,summary,sections}: DocumentProps) {
  usePageMeta({title,description,path:'/'+kind});
  const prefix = kind+'-';
  const contentsId = prefix+'contents';
  return (
    <PublicPage title={title} intro={intro} meta={'Version: '+date}>
      <section className="mb-6 rounded-card border border-line bg-surface p-4 sm:p-6" aria-labelledby={prefix+'summary'}>
        <h2 id={prefix+'summary'} className="text-card font-semibold">At a glance</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-body leading-7">{summary.map(item=><li key={item}>{item}</li>)}</ul>
        <p className="mt-4 text-support text-ink-2">Published by {SITE.operator}. <Link className="focus-ring text-primary underline" to="/contact">Contact NeuroClass</Link>. Read the separate <Link className="focus-ring text-primary underline" to={kind==='privacy'?'/terms':'/privacy'}>{kind==='privacy'?'Terms of Service':'Privacy Policy'}</Link>.</p>
      </section>
      <nav id={contentsId} className="mb-8 scroll-mt-24 rounded-card border border-line p-4 sm:p-6" aria-labelledby={contentsId+'-heading'} tabIndex={-1}>
        <h2 id={contentsId+'-heading'} className="text-card font-semibold">On this page</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-6">
          {sections.map(s=><li key={s.id}><a className="focus-ring text-primary underline" href={'#'+prefix+s.id}>{s.title}</a></li>)}
        </ol>
      </nav>
      <Prose>
        {sections.map((s,i)=><section key={s.id} aria-labelledby={prefix+s.id}>
          <h2 id={prefix+s.id} tabIndex={-1} className="scroll-mt-24">{i+1}. {s.title}</h2>
          {s.paragraphs.map(paragraph=><p className="mt-3" key={paragraph}>{paragraph}</p>)}
          {s.steps && <ol className="mt-3 space-y-2">{s.steps.map(step=><li key={step}>{step}</li>)}</ol>}
          <p className="mt-3 text-support"><a className="focus-ring underline" href={'#'+contentsId}>Back to contents</a></p>
        </section>)}
        <p><Link to="/contact">Contact NeuroClass</Link> for the current support and privacy request routes. Do not include passwords, identity documents or student records in an initial message.</p>
      </Prose>
    </PublicPage>
  );
}

export const PrivacyPage = () => <PolicyDocument kind="privacy" title="Privacy policy" description="What NeuroClass processes, why classroom and optional services use it, and how to manage permissions, corrections and deletion." intro="This notice explains what happens to information in the NeuroClass web service. Start with the summary or jump directly to the feature you use." sections={privacySections} summary={[
  'Public help pages are available without a classroom account. Optional Google Analytics and advertising are disabled. We do not sell personal information.',
  'Classroom records can include submitted work, grades and attendance. Teachers govern their classes and must review disputed records rather than relying on automated signals alone.',
  'Some activities request a camera or location. Face verification may send still images to a matching service. You can decline or revoke a permission; the particular task may then need another arrangement.',
  'Stopping collection, deleting an app record and erasing every external copy are different. For a particular record, use Contact or the institution’s established support route.',
]}/>;

export const TermsPage = () => <PolicyDocument kind="terms" title="Terms of service" description="Account and classroom responsibilities, use of assessments, integrations and AI tools, human review, limitations and support." intro="These terms explain the responsibilities that come with using a NeuroClass account and running or joining a classroom." sections={termsSections} summary={[
  'Use only an account, role and classroom you are authorized to access. Keep join codes, sign-in credentials and integration tokens private.',
  'Teachers set assessment rules and review academic decisions. Students should know what is permitted and have a route to raise a concern about a mark or attendance record.',
  'Upload only material you may use and share for the chosen purpose. Check AI suggestions and coding results against the original work and teaching criteria.',
  'Account terms are separate from the Privacy Policy, optional tracking choices, camera or location permissions and any guardian authorization that may be required.',
]}/>;
