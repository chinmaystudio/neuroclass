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
const updated = '28 December 2026';
const Contact: React.FC = () => <Link to="/contact">Contact NeuroClass</Link>;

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

export const PrivacyPage: React.FC = () => {
  usePageMeta({title:'Privacy policy', description:'What the NeuroClass web app processes for accounts, classes, attendance, proctoring, AI and optional services, and how to request help.',path:'/privacy'});
  return <PublicPage title="Privacy policy" meta={'Updated '+updated} intro="This notice covers the NeuroClass web service. You can read the public pages without a classroom account."><Prose>
    <h2>Who to contact</h2><p>The site operator is {SITE.operator}. See <Contact /> for the published contact channel. If you participate through a school, your institution sets classroom rules and decides how to use attendance records and grades. Ask it about institutional records and arrangements.</p>
    <h2>What is processed and why</h2>
    <ul>
      <li><strong>Account and classroom access:</strong> your name, email, teacher or student role, optional phone number, sign-in identifiers and classroom membership are used to authenticate you and show the right workspace. The authentication provider handles passwords. Google sign-in is optional and does not give NeuroClass your Google password.</li>
      <li><strong>Classwork:</strong> materials, uploaded files, submitted text and code, answer revisions, grades, feedback and appeal records support teaching and assessment. Teachers responsible for a class can view work and records for that class.</li>
      <li><strong>AI features:</strong> using the tutor or evaluation tools can send your prompt, relevant class materials, conversation context or submitted work to the configured AI service. Generated answers and suggested marks can be wrong. Do not enter secrets, medical information or unrelated personal details.</li>
      <li><strong>Face ID and attendance:</strong> enrollment uses face images to produce or update a matching profile. Verification can send still photos to a face-matching service. Depending on the session, the app processes match results, review decisions, timestamps and device location and accuracy for a classroom-area check. Location can be stored with the attendance record.</li>
      <li><strong>Monitored exams:</strong> the browser can estimate face presence, head pose and gaze and send signals, warning events, camera state, and browser events such as tab switching. If identity checks are enabled, still frames can be sent for matching, including during periodic checks. This is different from transmitting a continuous video recording. A warning is not proof of misconduct.</li>
      <li><strong>Operations:</strong> service providers may receive request timestamps, IP addresses, device or browser information and diagnostic logs while serving requests, maintaining reliability or investigating abuse.</li>
    </ul>
    <p>We do not sell your personal information or use classroom records for advertising.</p>
    <h2>Providers and integrations</h2>
    <p>The web app uses Supabase for sign-in, database and storage; Cloudflare Pages for the public site; a Next.js API normally hosted on Vercel; and configured face-matching and proctoring services. AI generation uses Google Gemini. Code may run with a configured Judge0 or Piston service. Classroom mail can use a configured email provider.</p>
    <p>If a teacher connects Google Drive, the integration uses Google's per-file access scope for files the app creates or the teacher selects or opens through the app. Importing a file can store a copy and extracted text in the classroom; disconnecting Drive does not by itself remove the classroom copy. An optional AI client connected using a personal access token can act within the account's role. Never share your token in a public message.</p>
    <h2>Choices about camera, location and monitoring</h2>
    <p>Review the checks shown before the session and decide whether to continue. You can decline a browser camera or location prompt, leave the session, or revoke site permissions in your browser. Declining can prevent that particular verification or exam flow from completing. Ask the teacher about an alternative before the deadline. Revoking browser permission stops future access; it does not erase earlier records.</p>
    <p>Signing in, accepting terms, or reading this notice is not blanket consent to monitoring, optional analytics, advertising or third-party AI integrations.</p>
    <h2>Browser storage, analytics and advertising</h2>
    <p>Browser storage supports sign-in, preferences, and retrying unsaved exam answers on this device. On a shared computer, sign out when finished. Clearing site data before confirming an exam submission can erase locally queued answers.</p>
    <p>Optional Google Analytics and advertising are disabled in this release. NeuroClass does not load those tags, including on classroom screens, even if a measurement or publisher identifier is configured. There is no optional tracking choice to accept. If advertising or analytics is introduced later, the operator must update this notice and implement the appropriate consent controls before collecting data.</p>
    <h2>Retention, access and deletion</h2>
    <p>Classroom records can remain after a class ends and may also be held by your school. Removing a browser permission, disconnecting an integration or signing out does not erase server records. Ask the operator or your institution for the retention period for a specific record, including retained backups and external-provider copies.</p>
    <p>You can update profile details and classroom email preferences in Settings. Where available, <strong>Delete Face ID data</strong> in Student Settings clears the app's saved biometric records and registration status. This is not a guarantee of immediate erasure from every provider, school record or backup. For other copies or a confirmation, use <Contact />.</p>
    <p>You can request access, correction or deletion and raise a concern. The response may depend on identity verification, your institution's obligations, applicable law and which party controls the record. If applicable, you can also contact the competent data protection authority. Do not send photographs or ID documents in an initial request.</p>
    <h2>Children and school use</h2>
    <p>Before using an account, camera, biometric verification or location for a child, the operator and institution must determine what authorization, notice, safeguards and parental or guardian consent are required. A student checking a box does not verify parental consent. If you are a student and unsure, involve your parent or guardian and your school before uploading samples.</p>
    <h2>Changes</h2><p>The date above identifies this notice. New purposes or optional services may require new notice and a separate choice. See the <Link to="/terms">terms of service</Link> for responsible classroom use.</p>
  </Prose></PublicPage>;
};

export const TermsPage: React.FC = () => {
  usePageMeta({title:'Terms of service', description:'Rules for using NeuroClass classrooms, assessments, AI tools, attendance and integrations.',path:'/terms'});
  return <PublicPage title="Terms of service" meta={'Updated '+updated} intro="These terms explain how teachers and students may use the NeuroClass web service. Read them before creating an account or inviting a class."><Prose>
    <h2>Your account and institution</h2><p>Use accurate account information, keep credentials and integration tokens private, and follow your institution's classroom rules. You may act for a school only if authorized to do so. If you are below the applicable age for using the service on your own, involve your parent or guardian and school before signing up.</p>
    <h2>Teacher responsibilities</h2><p>Share only materials you are allowed to use. Set deadlines and monitoring requirements in advance, explain what is collected, and arrange appropriate permissions and accommodations. Do not use a facial match, location result, warning or AI suggestion as the sole basis for a consequential decision about a student. Review disputed results and offer a way to raise a correction.</p>
    <h2>Student responsibilities</h2><p>Submit your own work unless the teacher permits collaboration. Do not impersonate another person, disclose classmates' records, share exam content without authorization, or attempt to bypass classroom controls.</p>
    <h2>Your content and integrations</h2><p>You retain rights you already hold in your materials. You authorize processing and sharing within the classroom and selected services only as needed to provide the features you use. Do not upload content that violates another person's rights. Review the access requested by optional integrations before connecting, and revoke unused tokens.</p>
    <h2>AI, code execution and reliability</h2><p>Automated feedback is a suggestion, not an official grade. Teachers should check generated materials and marks; students should check answers against their sources. Do not put passwords, API keys or unrelated personal information in prompts or code. Network or service interruptions can delay saves and results. Check the server's record and contact the teacher about discrepancies.</p>
    <h2>Acceptable use</h2><p>Do not harm, harass or mislead others, use the service for unlawful purposes, interfere with its operation, access other people's accounts without permission or redistribute private classroom records. Access may be restricted to protect users or investigate misuse.</p>
    <h2>Availability and liability</h2><p>We work to keep the service available, but cannot promise uninterrupted or error-free operation. The service is provided &quot;as is&quot; to the extent the law allows. We are not liable for indirect or consequential losses to the extent permitted by law. Nothing in these terms excludes rights that cannot lawfully be limited.</p>
    <h2>Privacy, changes and support</h2><p>The <Link to="/privacy">privacy policy</Link> describes processing and your choices. Agreement to these terms is not consent to optional tracking or every classroom monitoring feature. Nothing here limits rights or remedies that cannot be limited under applicable law. Use <Contact /> for questions or concerns.</p>
  </Prose></PublicPage>;
};

export const NotFoundPage: React.FC = () => {
  usePageMeta({title:'Page not found',noindex:true});
  return <PublicPage title="Page not found" intro="This address does not point to a NeuroClass page."><div className="flex flex-wrap gap-3"><Link to="/" className={buttonClasses('primary')}>Go to the home page</Link><Link to="/help" className={buttonClasses('outline')}>Browse the guides</Link></div></PublicPage>;
};