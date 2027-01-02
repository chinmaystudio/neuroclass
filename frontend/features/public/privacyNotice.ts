/**
 * Plain-language notice for the web product. No provider-specific retention
 * period, government identification requirement or business address is assumed.
 */
import type { PolicySection } from './PolicyDocument';

export const privacySections: PolicySection[] = [
  {
    id: 'scope-and-roles', title: 'Who this notice covers',
    paragraphs: [
      'This notice describes the NeuroClass web service, including its public guides and its signed-in teacher and student workspaces. Visiting a guide does not require a classroom account. Joining a class, submitting work, checking attendance and taking a monitored exam are separate activities with different data needs. A separate service you visit by following an external link is not covered by this notice.',
      'Your institution or teacher chooses the classroom activities, invites participants, sets assessment requirements and decides what will count as an official academic record. The hosting operator manages the web service and its configured providers. If your institution supplied NeuroClass, ask it who is responsible for its records and which institutional notice applies. An institution may retain its own copy of a record after the online classroom changes.',
    ],
  },
  {
    id: 'accounts', title: 'Accounts, roles and sign-in',
    paragraphs: [
      'Account details can include a name, email address, teacher or student role, account identifier and optional mobile number. The authentication provider handles email/password credentials. If you choose Google sign-in, Google handles its login screen and provides the identity information permitted by that flow. NeuroClass does not need your Google password. Signing in with Google is not permission to read all of your Google Drive.',
      'Classroom membership links an account to a class and, where supplied, a roll number or roster entry. It allows the service to decide which classroom materials, submissions and teacher actions are available. A name on a roster is not proof that a particular person signed in or completed work. Report incorrect associations before relying on them for an academic decision.',
      'Keep sign-in links and codes private. Never send a password, one-time code, account token or password-reset link when asking for help. The operator may need information to locate an account or verify a request, but a public message is not an appropriate place for credentials.',
    ],
  },
  {
    id: 'classwork', title: 'Classrooms, submissions and academic records',
    paragraphs: [
      'Teachers can create classrooms, teaching materials, questions, assignments, schedules and grading criteria. Students can supply answers, code, uploaded files and requests for review. The service can store drafts or revisions, submission status and time, test results, teacher feedback and changes to an attendance or grade record. These records help a teacher distinguish a saved draft from a submitted attempt and a provisional mark from a released result.',
      'A classroom material is intended for authorized members of that classroom. A student submission and any related evaluation are used in the student and teacher workflows rather than published as a search landing page. A teacher, student or authorized integration may still make a separate copy of something they can access. Search-engine directives are not access controls; account and classroom permissions determine authorized access.',
      'Upload only the material needed for the task. Remove unrelated names or identifiers from sample data. For example, a programming assignment that asks for a sample roster does not require a real class list. A private classroom is not a suitable location for unrelated identity documents, passwords, medical records or financial information.',
    ],
  },
  {
    id: 'face-and-camera', title: 'Face ID enrollment, camera access and identity checks',
    paragraphs: [
      'If a classroom uses face verification, enrollment uses face images to create or update a matching profile. The workflow can process sample images, a numeric face representation, a registration status, identifiers that link it to the student and classroom, and the verification result. A representation used for matching is sensitive biometric information even though it is not displayed as an ordinary photo.',
      'A verification check can send a still image to the configured face-matching service and return a match, non-match, confidence or review status. A monitored exam may repeat a check. Browser-based head-pose or face-presence estimation is different from a still-image identity comparison. Do not assume that all image processing stays on the device, or that authorizing the camera for one activity authorizes a different activity.',
      'Before continuing, read the checks shown for your session. Use a setting that avoids capturing other people where possible. You may decline a camera prompt or stop future camera access in the browser. If the teacher selected a required camera check, the particular flow may not finish. Ask the teacher about an alternative rather than sending a face photo to a public support channel. Turning off the camera does not delete previous observations or enrollment records.',
    ],
  },
  {
    id: 'location-attendance', title: 'Location and attendance verification',
    paragraphs: [
      'Some attendance sessions use a classroom area defined when a teacher opens the session. When requested and permitted, teacher or student device coordinates, reported accuracy and time can be processed to check whether the device is within the configured area. Attendance records can also include a student identifier, session identifier, verification method, observations, review decisions and timestamps. A session need not use every method.',
      'A location reading can be inaccurate indoors or in an area with weak reception. A device appearing outside the area or a match being rejected should not be treated as conclusive proof of absence. Tell the teacher the class and approximate session time and request a review. Do not post a map of your movements or a screenshot containing other students merely to identify the session.',
      'Location permission can be declined or revoked through the browser or device. That choice can stop a location-based check and may require another arrangement with the institution. It does not erase coordinates already included in an attendance record. Clearing the browser history is not a request to correct the class register.',
    ],
  },
  {
    id: 'exam-signals', title: 'Timed exams, proctoring and human review',
    paragraphs: [
      'A timed attempt can store the start and expiry time, submitted answers and revisions, whether an answer was marked for review, the submission source, grading state and result. Where proctoring is enabled, the browser can report camera state, face presence, head direction, gaze-related measures or browser events such as leaving full screen or switching tabs. Implemented identity checks can also send still frames. These workflows should not be described as broadcasting a continuous camera recording.',
      'Signals may be associated with an attempt and presented to a teacher as warnings or a review history. Different signals have different meanings: an interrupted connection is not an action by a student; temporary loss of a face can result from lighting, camera position or assistive technology. An event or score does not by itself establish cheating, identity or intent.',
      'If you dispute a result, identify the specific test or session and the event or mark in question. Explain relevant circumstances directly to the responsible teacher and use the available appeal or correction route. Avoid sharing the entire exam, hidden test cases or another person\'s result as evidence.',
    ],
  },
  {
    id: 'ai-and-code', title: 'AI assistance, document extraction and code execution',
    paragraphs: [
      'Uploaded or imported materials can be stored, have their text extracted, and be divided into passages for classroom search and tutoring. When a person uses the classroom tutor, their question, selected source text, relevant conversation context or a learning profile can be included in a request to the configured AI service. A teacher using generation or evaluation tools can supply question content, rubrics, answers or student work. The purposes are to produce learning assistance or draft feedback, not to establish an infallible grade.',
      'Teachers may choose a compatible browser on-device model, a configured cloud Gemini service or a deterministic practice builder. Cloud drafting sends the curriculum prompt and generation parameters to the configured AI service; on-device generation requires a compatible local browser model. Keep student personal information out of question drafting. Review and select questions before saving. Use the published Contact route to request review of unsafe generated content.',
      'AI output can be incomplete, omit important context, or attribute a claim to the wrong passage. A teacher should examine the original work and rubric before relying on a suggestion. A student should compare explanations with the supplied materials. Do not include personal information unless it is necessary for the particular activity and you have authority to use it. Refer questions about an external provider\'s retention or model-training terms to the operator; this notice does not promise that every provider uses identical settings.',
      'Coding features can send submitted source, language, test input and execution limits to a configured sandbox. The service can receive program output, timing, errors and case outcomes for display or grading. Do not paste production secrets, tokens, private datasets or other people\'s files into a code runner. Hidden cases are intended for assessment, not public distribution.',
    ],
  },
  {
    id: 'integrations', title: 'Google Drive, connected AI clients and notifications',
    paragraphs: [
      'Google sign-in and connecting Drive are separate choices. A teacher who connects Drive uses a per-file authorization scope for files the app creates or that the teacher selects or opens through the app. Importing can create a classroom copy and extracted text. Revoking Google access can prevent later access through that connection; it does not automatically delete the classroom copy, downloaded files or a teacher\'s own original.',
      'When you connect an AI app such as Claude or ChatGPT through OAuth, NeuroClass displays the permissions it requests. Read access lets the provider retrieve your classroom names and subjects, test and assignment titles, schedules and status. Teacher management can also expose join codes, questions and answer keys and let the app change or publish assessments. Optional records access can share student names, roll numbers, submitted work, scores and feedback and lets the app perform grading actions. Check your institution’s rules before sharing any student information.',
      'NeuroClass stores an authorization record linked to your account, including the app identifier, permissions, credential hashes and expiry. You can disconnect it in Connect AI under Manage connections. This stops future access through that authorization. It does not undo changes or delete copies in another service. The AI provider’s own policies and settings govern data it receives. If you choose to include classroom names in a prompt, pasting it shares those names even without a live connection.',
      'A personal access token can allow a connected AI client to use supported NeuroClass actions under the account\'s role. Review the client\'s own privacy and data-handling terms before connecting it. Content passed to the client can leave the NeuroClass deployment. Keep tokens private, use separate tokens for distinct clients, remove unused access and report a suspected disclosure. Revocation does not retrieve information the client already received.',
      'When configured, a classroom notification provider can receive a recipient email address and the information needed to deliver a message about an assignment, test or result release. Classroom notification preferences can be changed in Settings. Delivery to an email inbox can create a copy outside NeuroClass, and changing a preference does not remove messages already delivered.',
    ],
  },
  {
    id: 'recipients', title: 'Who can receive information',
    paragraphs: [
      'Teachers responsible for a class can see the records needed to deliver and review its activities, including roster information, submitted work, marks, attendance and relevant exam events. Students use the student-facing views for their own work and the materials shared with their class. People who operate the service and its providers may process information needed to authenticate people, deliver requests, troubleshoot failures and protect the service.',
      'The project is designed to use Supabase for authentication, database and storage, Cloudflare Pages for the public frontend, and a Next.js API normally hosted on Vercel. The deployment may use separate face-matching and proctoring services, Google Gemini for AI features, and a configured code runner or mail provider. An external service is involved only in the functions for which it is used. Provider regions, contracts and retention arrangements depend on the deployment; do not infer a specific country of storage or deletion period from a provider name.',
      'We do not sell your personal information or use classroom records for advertising. If an institution exports a register, gradebook or assignment report, that institution controls the subsequent use and distribution of its copy. Ask it about access controls for files stored outside NeuroClass.',
    ],
  },
  {
    id: 'storage-and-tracking', title: 'Browser storage, logs and optional tracking',
    paragraphs: [
      'Browser storage supports sign-in sessions, interface settings and recovery of some unsaved exam edits. In a shared browser, leaving a session open can expose information to the next person using that profile. Finish the activity, confirm the server\'s submission status and sign out. Clearing site data before a pending answer has reached the server can remove the only local copy of that edit.',
      'Serving a website ordinarily involves connection and diagnostic information such as a request time, IP address, browser information or error details. Hosts and APIs may process those items to deliver responses, limit abuse and diagnose outages. A technical log, a teacher-visible class record and an advertising profile are different types of processing.',
      'Optional Google Analytics and advertising are disabled in this release. The application does not initialize those tags, even if a legacy measurement or publisher identifier is configured. Static verification metadata is not an advertising request. There is no optional tracking choice that you must accept to read a guide. Any later introduction of optional tracking must be accompanied by appropriate disclosure and controls before the processing starts.',
    ],
  },
  {
    id: 'retention', title: 'Retention, copies, backups and protection',
    paragraphs: [
      'The retention question depends on the record. A local retry queue exists to help complete an attempt; an official grade or attendance record may be needed by an institution after the class closes; a provider log or backup may follow a different lifecycle. Closing a classroom, signing out or uninstalling a browser does not by itself erase all these records. No single fixed period for all records is promised here.',
      'Ask the operator or institution for the retention period for the particular category you care about, whether a third-party service holds a copy, and whether deletion includes active storage, archived records and backups. A downloaded file, email or external model output may still exist outside the operator\'s systems. Some records may need to be preserved for a legitimate dispute or an applicable obligation.',
      'Role-based access, authentication and server checks are used to limit who can use classroom functions. They do not make any online system risk free. If you see another person\'s record unexpectedly, stop viewing it and report the classroom, screen or approximate time without downloading, copying or circulating the record.',
    ],
  },
  {
    id: 'choices-and-requests', title: 'How to exercise choices or raise a concern',
    paragraphs: [
      'Account Settings can let you update profile details and classroom email preferences. Where available, Delete Face ID data in Student Settings clears the app\'s stored biometric records and registration status. It does not guarantee immediate erasure from every external provider or backup. Ask for confirmation if you need the status of a specific copy. Revoking device permissions prevents future access through those permissions; deleting a record is a separate request.',
      'You can ask about access, correction, deletion, withdrawal or a complaint. Your legal rights and the correct recipient can depend on your jurisdiction, institution and the record. A request concerning an official mark should normally involve the teacher or institution that made the academic decision. A concern about website processing can be raised through the published Contact route. If an operator address is not listed, use the established institutional channel rather than guessing a mailbox.',
    ],
    steps: [
      'Name the category of record, the class or session if relevant, and the outcome you want. For example: “Please review my attendance for this session” is more useful than a full history of your device location.',
      'The operator or institution may need to verify that you are the account holder or an authorized representative. Do not send passwords, face images or identity documents in an initial email.',
      'If a correction is made, ask which record was changed and whether a separate exported copy or report needs updating. If the issue remains unresolved, ask about escalation through your institution or the competent authority where applicable.',
    ],
  },
  {
    id: 'young-people', title: 'Children, guardians and institutional use',
    paragraphs: [
      'A school deployment can involve children or other people who need support to make a choice. Before inviting them to use sensitive features, the operator and institution must determine which notices, authorizations, safeguards and parental or guardian consent are needed. A browser permission, a role selection or a checked account-terms box is not proof of age, guardianship or verifiable parental consent.',
      'If you are a student and do not understand why your camera or location is being requested, pause and ask your teacher, parent or guardian. If you are arranging a class, explain the purpose, what information is used, who reviews it and what to do if participation is not feasible. Do not treat lack of a compatible device, a disability or a refusal to grant permission as evidence of dishonesty.',
    ],
  },
  {
    id: 'changes', title: 'Changes and related terms',
    paragraphs: [
      'The date at the top identifies this version of the notice. A materially different use of information may require a new notice or an additional choice. Acceptance of account terms does not authorize every future use of classroom information. Review the separate Terms of Service for account and classroom responsibilities and the Contact page for the currently published request channel.',
    ],
  },
];
