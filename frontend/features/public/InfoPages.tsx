import React from 'react';
import { Link } from 'react-router-dom';
import { buttonClasses, Card } from '../../components/ui';
import { SITE } from '../../config/site';
import { Prose, PublicPage } from './PublicLayout';
import { usePageMeta } from './usePageMeta';
import { contactMailbox as mailbox, reportMailto } from './reportContact';
import { OFFICIAL_YOUTUBE_CHANNEL } from './content';

// Publish only a single, explicitly configured address. Never infer a support
// address from a repository owner, sign-in account, git author or visitor.

const requestLink = (subject: string) => 'mailto:' + mailbox + '?subject=' + encodeURIComponent('NeuroClass: ' + subject);

export const AboutPage: React.FC = () => {
  usePageMeta({ title: 'About NeuroClass AI Classroom', description: 'Meet the independent student-led NeuroClass project from Pune, India, and explore its classroom, assessment, coding IDE and teacher-reviewed AI workflows.', path: '/about' });
  return <PublicPage title="About NeuroClass AI Classroom" intro="NeuroClass is a classroom learning management web app for teachers and students, available at its official website. It brings class materials, online tests, a browser coding IDE, assignments, attendance and AI tutoring into one workspace."><Prose>
    <h2>What is NeuroClass?</h2><p>The NeuroClass learning application is operated by {SITE.operator}. Its official website is <a href={SITE.url + '/'}>{SITE.url}</a>. It is designed for teacher-directed classroom work, not an autonomous school or a system that independently decides grades or attendance. An account and classroom membership are necessary to use the private tools.</p><h2>Our origins in Pune, India</h2><p>NeuroClass is an independent student-led education technology project. Team NeuroClass earned first prize at the AlgoVerse 2026 hackathon at Bharati Vidyapeeth College of Engineering, Pune. <a href="https://in.linkedin.com/company/algorandbharat">AlgoBharat</a> publicly highlighted the earlier project under the name NeuroClass AI; PCCOE recorded the team result in its <a href="https://www.pccoepune.com/pdf/samvaad/Samvaad-5%2810%29-August-2026.pdf#page=22">August 2026 Samvaad newsletter (page 22)</a>. This recognition describes the earlier project, not a certification or endorsement of the current application.</p><p>Explore the <a href="https://github.com/chinmaystudio/neuroclass">public NeuroClass source repository</a> and <Link to="/help">product documentation</Link> for current functionality. Find product videos and updates on the <a href={OFFICIAL_YOUTUBE_CHANNEL}>official NeuroClass AI Classroom YouTube channel</a>. The present website is focused on classroom management, online assessments, assignments and teacher-directed AI assistance.</p><h2>For teachers</h2><p>Create a classroom and share its join code. Publish materials, set assignments and tests, review student work and release results. Coding tasks support local Python and JavaScript previews, with automatic hidden-case grading dependent on a configured trusted runner. The class tutor can use the materials supplied for that class.</p>
    <h2>For students</h2><p>Join your teacher's class, find learning materials, submit assignments and view released results. Read the requirements before starting an exam or attendance session. The checks selected by a teacher can vary by class.</p>
    <h2>AI-assisted classroom and integration</h2><p>Read the <Link to="/help/agentic-classroom">agentic classroom workflow guide</Link> and <Link to="/help/mcp-integration">MCP integration guide</Link>. Compatible AI clients can use documented tools with role-scoped access tokens, while teachers remain responsible for reviewing changes to assessment content, marks and released results.</p><h2>Human review matters</h2><p>A face match or proctoring warning can be wrong. It should start a review, not settle a question about attendance or misconduct. If a record looks wrong, ask your teacher to review it and explain what happened.</p>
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
    <Card><div id="safety-report" className="scroll-mt-24"><h2 className="text-card font-semibold">Report harmful AI output or classroom content</h2>
      <p className="mt-2 text-body">If something in NeuroClass is abusive, unsafe, or inappropriate, report it privately for human review. Give the feature, approximate time and a brief description; do not repeat harmful content or send another student’s private information. Do not include exam answers, passwords, face images or location coordinates.</p>
      {mailbox ? <><div className="mt-4 flex flex-wrap gap-2"><a className={buttonClasses('outline','md')} href={reportMailto('AI content')!}>Email an AI safety report</a><a className={buttonClasses('outline','md')} href={reportMailto('Classroom content or user')!}>Email a classroom safety report</a></div><p className="mt-3 text-support text-ink-2">The link opens an empty email draft with a category subject; nothing is sent automatically. If your device cannot open the mail app, copy the operator address below into your email client. Ask the operator or your institution to review the concern and take appropriate action. For an urgent concern, also contact your teacher or school through its established safety channel.</p></> : <p className="mt-3 text-support text-ink-2">A public operator mailbox is not configured yet. Report privately to your teacher or school administrator using your institution’s established safety channel. This website cannot receive or verify a report yet.</p>}
    </div></Card>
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