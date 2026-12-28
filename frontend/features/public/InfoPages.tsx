import React from 'react';
import { Link } from 'react-router-dom';
import { buttonClasses, Card } from '../../components/ui';
import { SITE } from '../../config/site';
import { Prose, PublicPage } from './PublicLayout';
import { usePageMeta } from './usePageMeta';

// Publish only a single, explicitly configured address. Never infer a support
// address from a repository owner, sign-in account, git author or visitor.
const mailbox = SITE.contactEmail && /^[^\s@,;?&#<>]+@[^\s@,;?&#<>]+\.[^\s@,;?&#<>]+$/.test(SITE.contactEmail) ? SITE.contactEmail : null;
const requestLink = (subject: string) => 'mailto:' + mailbox + '?subject=' + encodeURIComponent('NeuroClass: ' + subject);

export const AboutPage: React.FC = () => {
  usePageMeta({ title: 'About NeuroClass', description: 'Why NeuroClass exists, what it does, and the principles behind its proctoring and attendance features.', path: '/about' });
  return <PublicPage title="About NeuroClass" intro="NeuroClass brings class materials, assignments, exams and attendance into a single classroom workspace."><Prose>
    <h2>For teachers</h2><p>Create a classroom and share its join code. Publish materials, set assignments and tests, review student work and release results. Coding tasks can use an isolated code runner, and the class tutor can use the materials supplied for that class.</p>
    <h2>For students</h2><p>Join your teacher's class, find learning materials, submit assignments and view released results. Read the requirements before starting an exam or attendance session. The checks selected by a teacher can vary by class.</p>
    <h2>Human review matters</h2><p>A face match or proctoring warning can be wrong. It should start a review, not settle a question about attendance or misconduct. If a record looks wrong, ask your teacher to review it and explain what happened.</p>
    <p>Start with the <Link to="/help">teacher and student guides</Link>, read the <Link to="/privacy">privacy policy</Link>, or visit <Link to="/contact">Contact</Link> for help.</p>
  </Prose></PublicPage>;
};

export const ContactPage: React.FC = () => {
  usePageMeta({ title: 'Contact', description: 'Find help with NeuroClass, report a problem, or ask about privacy, corrections and deletion.', path: '/contact' });
  return <PublicPage title="Contact NeuroClass" intro="Choose the kind of help you need. You do not need to sign in to read this page."><div className="flex flex-col gap-5">
    <Card><h2 className="text-card font-semibold">Product support and accessibility</h2>
      <p className="mt-2 text-body">For a sign-in problem, broken page or accessibility barrier, include the page name, device or browser, what you expected and what happened. The <Link className="text-primary underline" to="/help">help guides</Link> cover joining classes and submitting work.</p>
      {mailbox && <a className={buttonClasses('primary','md','mt-4')} href={requestLink('Product support')}>Email product support</a>}
    </Card>
    <Card><h2 className="text-card font-semibold">Privacy, corrections and deletion</h2>
      <p className="mt-2 text-body">Explain whether you want access, a correction, deletion, or to withdraw a permission. Use your account email if practical. We may need to confirm your identity or involve the institution that manages the record. Do not include passwords, one-time codes, identity documents, face images, location coordinates or other students' details.</p>
      {mailbox && <a className={buttonClasses('outline','md','mt-4')} href={requestLink('Privacy request')}>Email a privacy request</a>}
      <p className="mt-2 text-body"><Link className="text-primary underline" to="/privacy">Read how NeuroClass handles data and requests.</Link></p>
    </Card>
    <Card><h2 className="text-card font-semibold">Contact details</h2>
      {mailbox ? <><p className="mt-2">Operator: {SITE.operator}.</p><p>Email: <a className="text-primary underline" href={'mailto:'+mailbox}>{mailbox}</a>.</p><p className="mt-2 text-support text-ink-2">Email buttons open a draft in your mail app. Nothing is sent until you send it. If the link does not open, copy the address above.</p></>
       : <p className="mt-2">No public operator mailbox has been published for this deployment. If your school provided NeuroClass, contact the teacher or administrator who invited you through your school's usual support channel. This page cannot receive a private message.</p>}
    </Card>
    <Card><h2 className="text-card font-semibold">A grade or attendance mark</h2><p className="mt-2">Contact the teacher for that classroom. Ask for review of the specific test or attendance session; use the result or attendance correction option when available. A camera or connection problem is useful context, not evidence of misconduct.</p></Card>
  </div></PublicPage>;
};

export { PrivacyPage, TermsPage } from './PolicyDocument';

export const NotFoundPage: React.FC = () => {
  usePageMeta({title:'Page not found',noindex:true});
  return <PublicPage title="Page not found" intro="This address does not point to a NeuroClass page."><div className="flex flex-wrap gap-3"><Link to="/" className={buttonClasses('primary')}>Go to the home page</Link><Link to="/help" className={buttonClasses('outline')}>Browse the guides</Link></div></PublicPage>;
};