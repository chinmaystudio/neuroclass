/** Product terms for the web service; do not invent a legal entity, venue,
 * indemnity, mandatory arbitration or warranty that the owner has not approved. */
import type { PolicySection } from './PolicyDocument';

export const termsSections: PolicySection[] = [
  {
    id: 'scope-and-agreement', title: 'What these terms cover',
    paragraphs: [
      'These terms describe acceptable use of the NeuroClass web service by teachers, students and other authorized participants. They cover accounts, classrooms, learning materials, tests, assignments, attendance, AI-assisted features and supported integrations. They do not replace an institution\'s own academic rules, accommodation procedures or records policy. Read the Privacy Policy separately for the processing associated with each feature.',
      'Review the terms before creating an account or inviting a class. If you do not agree, do not create an account or proceed with onboarding. You may still read public help pages. A person acting for a school or other organization must have authority to do so. Merely listing an organization or choosing a teacher role is not evidence that the organization approved a deployment.',
      'Agreeing to these terms is not consent to optional tracking, permission to open your camera, approval to record someone else, or a substitute for any authorization required for a child. A feature-specific notice or device prompt concerns that feature only. Do not assume that access to a feature authorizes every possible use of it.',
    ],
  },
  {
    id: 'accounts-and-roles', title: 'Accounts, roles and secure access',
    paragraphs: [
      'Provide accurate account and role information, use an email address you are authorized to use and keep access credentials private. If your institution manages your account, follow its process for joining or leaving a class. Use a teacher role only for classes and learners you are authorized to manage. Do not create an account in another person\'s name or share an account to take an assessment.',
      'Only share a join code with the people who are meant to enter the classroom. A code can be forwarded, so review the roster and address unknown members before distributing private materials or grades. If a student is linked to the wrong account or class, correct the association rather than using another person\'s login to see the work.',
      'On shared computers, sign out when you finish. If you suspect an account, join code or integration token was disclosed, stop using the affected credential and use the appropriate account or token controls. Contact the responsible teacher, institution or operator. Do not send the credential itself as part of a support request.',
    ],
  },
  {
    id: 'institutions-and-children', title: 'Institutional responsibilities and young users',
    paragraphs: [
      'An institution considering NeuroClass should decide who operates its deployment, who can teach and administer classes, which features are appropriate, and who receives privacy or accessibility concerns. It should understand provider settings, retention practices, review workflows and fallback arrangements before processing real student information. A successful software test does not establish that a deployment is suitable for every exam or official record.',
      'Where age, guardianship or educational use triggers additional obligations, the operator and institution must determine and meet them before using the affected feature. A student who is unsure whether they may use the service should involve a parent or guardian and the institution before registering or providing biometric or location information. These terms do not assert that a teacher can consent for a family in all circumstances.',
      'If participation depends on a camera, recent browser, network connection or accessible input method, communicate this before the activity. Consider how a student with a disability, incompatible device or unreliable connection can participate or ask for review. NeuroClass does not decide the appropriate accommodation for an institution.',
    ],
  },
  {
    id: 'teacher-workflows', title: 'Creating and operating a classroom',
    paragraphs: [
      'Teachers are responsible for the classrooms, material and assessments they create. Review the intended audience, schedule, marks, correct answers, allowed languages, test cases, due dates and result-release settings before publication. Preview a practice activity using fictional records if a new configuration or combination of features has not been tried.',
      'Explain what students should submit, which resources or collaboration are permitted, what will be checked automatically and which parts need teacher judgment. If a task requires a file, use a workflow that actually accepts that file. Do not promise a student that an upload, grading decision or email delivery has succeeded unless the appropriate record confirms it.',
      'Keep student information within the authorized classroom and staff group. If you export results or share a report, verify the destination, recipient, included students and fields. Do not publish a screenshot, gradebook, face sample or list of student email addresses in public documentation, a public AI prompt or an unrelated group.',
    ],
  },
  {
    id: 'student-workflows', title: 'Participating in classes and assessments',
    paragraphs: [
      'Join only a class you have been invited to use. Read the instructions, timing, permitted resources and checking requirements before beginning. Submit your own work unless the teacher explicitly allows collaboration, outside assistance or an AI tool. A feature being available in the browser does not override an assessment rule.',
      'A draft, a successful sample code run and a submitted attempt are different things. Review the save and submission status before leaving a session. If a connection interruption makes the result uncertain, reconnect and check the attempt or ask the teacher to confirm the server record. Do not clear browser storage while your only copy of an edit may still be queued on the device.',
      'Tell the teacher about an incorrect question, inaccessible format or unexpected behavior without distributing hidden cases or exam content to classmates. When asking for a correction, identify the assessment and the issue without disclosing passwords, tokens or other people\'s work.',
    ],
  },
  {
    id: 'marking-and-review', title: 'Marking, proctoring, attendance and review',
    paragraphs: [
      'Objective questions can use the teacher\'s answer key, and coding questions can use a configured runner. Written explanations, ambiguous responses, infrastructure failures and disputed marks can require human review. Teachers remain responsible for checking whether the result reflects the question, published criteria and student work before treating it as official.',
      'Camera signals, browser events, face matches and location checks can be affected by lighting, background conditions, device accuracy, accessibility tools and network behavior. A warning is a reason to examine context; it must not be the sole basis for a consequential decision about a student. An indeterminate runner outcome should not be treated as proof that a program is wrong.',
      'Use available appeal or correction features where appropriate, or contact the teacher or institution that owns the record. Ask for review of the specific event, original submission or attendance session. If a report has already been exported, the institution may need to reconcile its copy separately. NeuroClass does not promise that every dispute will result in a changed grade or attendance status.',
    ],
  },
  {
    id: 'content-and-permission', title: 'Your materials and the permission needed to host them',
    paragraphs: [
      'You retain the rights you already hold in original assignments, answers, code, notes and other materials. By uploading or submitting them, you authorize storage, processing and display to the people and services needed for the classroom features you choose. For example, importing a document can create a classroom copy, and executing a coding answer sends the program to the configured execution service. This permission is not permission to sell student information.',
      'Upload material only when you have the right and authority to use it in that classroom and with any selected provider. A file being accessible by a Drive link does not mean that copying it into a class or sending it for AI processing is authorized. Do not upload copyrighted works, confidential records or third-party personal information merely because it is technically possible.',
      'If you believe content was shared incorrectly, identify the item and the class through an appropriate private channel. Explain your relationship to the material and what correction you seek. Do not publicly repost the material, a student\'s submission or a personal identifier to demonstrate the problem.',
    ],
  },
  {
    id: 'ai-and-coding', title: 'AI assistance and code execution',
    paragraphs: [
      'The tutor and generation or evaluation tools can produce explanations, questions and suggested feedback. Treat these as drafts. Check the original classroom source, calculations and rubric. An answer can sound confident and still be incomplete or incorrect; a suggested mark is not a substitute for a teacher\'s final decision.',
      'A prompt, excerpt, submitted code or assignment may be processed by an external service when that feature is used. Avoid including personal data or confidential information that the activity does not need. Never put passwords, API keys, access tokens or production credentials in code samples or test cases.',
      'Use the coding sandbox for the assigned task and authorized practice. Do not use it to interfere with other users or systems, evade resource limits or run unrelated workloads. Providers may impose execution, time or memory limits. If a runner is unavailable, preserve the submitted source and involve the teacher rather than claiming an unverified score.',
    ],
  },
  {
    id: 'third-party-services', title: 'Connected services, email and delegated actions',
    paragraphs: [
      'Google sign-in authenticates an identity. Connecting Google Drive for a class is a separate action with a different scope. Review the files selected for import and who will be able to read the classroom copy. Disconnecting an integration does not automatically erase imported material or copies already obtained by authorized recipients.',
      'The NeuroClass connector for AI apps uses the same account role and classroom permissions as the signed-in user. Check the permissions shown during OAuth approval. Teachers remain responsible for reviewing assessment content, publication, grades and result releases. Use student records with a connected provider only when authorized by your institution. You can withdraw an authorization in Connect AI under Manage connections.',
      'Connecting a supported AI client through a personal token can let that client perform actions within the role associated with the token. Select a client you trust, read its terms, keep the token out of shared messages and revoke unused tokens. Review actions that can publish a test, distribute material or release results before instructing a client to perform them.',
      'An email notification is a convenience, not the sole official record of a deadline, submission or result. Check inside the classroom if a message is delayed or missing. You can manage available email preferences in Settings. External services may have different availability or handling practices; check their terms before using them outside the NeuroClass workflow.',
    ],
  },
  {
    id: 'permitted-use', title: 'Acceptable use and responsible reporting',
    paragraphs: [
      'Use NeuroClass for authorized educational activities and related support. Do not harass, impersonate or discriminate against another person; upload unlawful or harmful material; share private classroom records without authorization; or disrupt the service. Do not attempt to access accounts, classrooms, files or hidden assessment material that you are not permitted to see.',
      'If you encounter unexpected access or a service error, stop at the point necessary to recognize the problem. Report the affected feature and approximate time privately. Do not collect additional records, test other accounts or distribute screenshots containing student information. The ability to view something in a browser does not give permission to reuse it.',
      'Access may be restricted or suspended to protect users, respond to misuse, investigate a concern or comply with applicable obligations. If you believe access was restricted in error, use the published Contact or institutional support route and describe the account and problem without sending credentials.',
    ],
  },
  {
    id: 'continuity', title: 'Changes, interruptions and leaving a class',
    paragraphs: [
      'The service depends on hosting, authentication, network access, the user\'s browser and any configured feature providers. Maintenance, outages or changes can affect individual workflows. For an important assessment, teachers should establish how to communicate during an interruption, preserve submissions and decide when to reschedule or review disputed records.',
      'Leaving a class, signing out, revoking camera permission and requesting erasure are distinct actions. An institution may need a submitted assignment or grading record after the class ends. Ask the relevant institution or operator what will happen to specific records before closing an account, deleting a local copy or disconnecting a provider.',
      'These terms do not authorize a charge or enroll you in a paid service. If a separate fee, subscription or paid third-party service is ever offered, review its pricing and terms before agreeing to it. Do not assume a feature description is a promise that the feature is enabled in every deployment.',
    ],
  },
  {
    id: 'liability-and-rights', title: 'Availability, limitations and rights you keep',
    paragraphs: [
      'We work to keep the service available and secure, but it may not always be uninterrupted, accurate or error free. To the extent permitted by law, the service is provided “as is” and we are not liable for indirect or consequential losses. These limitations do not excuse obligations or exclude rights, remedies or liability that cannot lawfully be limited.',
      'The service supports educational workflows; it does not certify an institution\'s assessment, guarantee an academic outcome, establish the identity of a person in every situation or guarantee a particular legal or regulatory determination. Decisions about official educational records must be reviewed by the responsible institution.',
      'Questions about these terms can be raised privately through the published Contact page or the school\'s established channel. Nothing here requires a student to publish personal details to complain, gives up a mandatory right to approach a competent authority, or designates an unverified jurisdiction or forum.',
    ],
  },
  {
    id: 'privacy-and-updates', title: 'Privacy, updates and contact',
    paragraphs: [
      'Read the Privacy Policy for the categories of information used by the web service, its providers, device permissions, retention questions and how to request a review. A separate institution can have obligations regarding its own copies and decisions. The operator should not rely on agreement to general terms as the only basis for sensitive classroom processing.',
      'The date shown on this page identifies this version. If a material change affects rights, responsibilities or a new use of information, review the updated terms and any separate notice or choice presented for that change. Use the Contact page for questions about the version in use or how to raise a concern.',
    ],
  },
];
