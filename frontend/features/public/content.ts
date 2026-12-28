/**
 * Public, indexable pages. Plain data (no React) so the build step can read it
 * to write the sitemap and per-page <head> tags. Keep every statement true to
 * what the product actually does.
 */

export type Section = { heading: string; paragraphs?: string[]; steps?: string[]; bullets?: string[] };
export type Guide = { slug: string; title: string; description: string; audience: 'Teachers' | 'Students' | 'Everyone'; minutes: number; sections: Section[] };

export const GUIDES: Guide[] = [
{
  slug: 'coding-exams-in-the-browser',
  title: "Set up a coding exam with the browser IDE",
  description: "Configure languages, sample inputs and hidden test cases in NeuroClass, then check what students can run and what teachers need to review.",
  audience: "Teachers",
  minutes: 5,
  sections: [
    {
      heading: "Decide whether this should be a timed exam",
      paragraphs: [
        "Use a coding exam when you need a timed attempt and executable cases. For a multi-day lab or work that needs a report, use a classroom assignment instead. The browser editor and the code runner are separate: students can edit code in the browser, but a configured execution provider is needed to run it."
      ]
    },
    {
      heading: "Specify a program students can actually test",
      paragraphs: [
        "For example, ask for a program that reads a count followed by that many integers and prints their sum. State where input comes from, the permitted range, whether zero items is valid, and the exact output format. Prefer a single number without prompts such as “Enter a value”. That makes automated comparison meaningful."
      ]
    },
    {
      heading: "Choose languages and cases",
      steps: [
        "In the classroom Tests area, create a test and add a coding question. Choose the allowed languages and add starter code where it removes setup work rather than giving away the solution.",
        "Add a visible example: input 3 followed by 4, −2 and 5 should produce 7. Enter numbers using ordinary ASCII minus signs and the whitespace format described in the prompt.",
        "Add hidden cases with distinct purposes, such as all negative inputs or repeated values. Test an empty list only if your prompt explicitly allows it. Set case weights to reflect the learning objective.",
        "Choose realistic execution limits. Run a known-correct solution and a deliberately incomplete one in a practice class so you know which cases each passes."
      ]
    },
    {
      heading: "What a student sees",
      paragraphs: [
        "The editor exposes the languages you selected, starter code if provided, and visible sample cases. Students can use sample runs and custom input to inspect output. A successful sample run is not a submission or a promise of full marks: hidden cases may test conditions the samples do not."
      ]
    },
    {
      heading: "Review a result before releasing it",
      bullets: [
        "Compare the submitted source, language and case outcomes. Look for ambiguous formatting instructions before assuming the program is incorrect.",
        "A runner outage or an indeterminate result is different from a wrong answer. Hold the grade for review rather than awarding a zero for infrastructure failure.",
        "Start with fictional users and an ungraded run. Check that students can reconnect, submit and see the intended release status in the deployment you will actually use."
      ]
    }
  ]
},
{
  slug: 'choosing-assessment-formats',
  title: "Choose an assessment format: quiz, written answer, coding or file submission",
  description: "Match your learning objective to the right NeuroClass assessment and decide what can be marked automatically and what needs a teacher.",
  audience: "Teachers",
  minutes: 5,
  sections: [
    {
      heading: "Start with the evidence you need",
      paragraphs: [
        "Before adding a question, finish the sentence “I will know the student understands this when they can …”. Recognising a correct option, calculating a measurement, explaining a design decision and writing a working program are different kinds of evidence. Choose the response format after that decision."
      ]
    },
    {
      heading: "Choice questions for decisions",
      bullets: [
        "Use single-choice or true/false for one unambiguous answer. Distractors should represent plausible mistakes, not grammar clues.",
        "Use multiple-select when several choices can be correct. If you enable partial credit, tell students before the test; selecting incorrect options can reduce credit. Decide explicitly whether negative marking is appropriate."
      ]
    },
    {
      heading: "Numbers and brief text",
      bullets: [
        "A numerical response is useful for a calculated value. Specify units in the prompt and configure a tolerance if rounding is acceptable. A measured voltage reported to two decimal places should not need the precision of an unrounded calculation.",
        "For a short answer or fill-in-the-blank question, add accepted alternatives and review case sensitivity. For example, if both a full term and its abbreviation demonstrate the same learning, list both. Do not use exact text matching to judge an explanation."
      ]
    },
    {
      heading: "Reasoning, programs and uploaded work",
      bullets: [
        "Use a long answer for reasoning. Prepare a scoring guide that separates the conclusion from the justification, then review the student's response before publishing a score.",
        "Use a coding question when behavior can be checked against inputs and expected output. Cover ordinary and boundary conditions, and explain what the sample cases do not establish.",
        "For reports, diagrams and document uploads, use a classroom assignment. The exam question view directs students to assignment uploads; do not promise an in-exam file drop that students cannot use."
      ]
    },
    {
      heading: "A practical mixed assessment",
      paragraphs: [
        "For a data-structures lesson, ask students to select a suitable structure, explain one trade-off in writing, then implement a small operation in the coding workspace. The first item checks recognition, the second reasoning and the third behavior. Review them separately rather than treating successful code as proof that every design choice was understood."
      ]
    },
    {
      heading: "Pilot the grading policy",
      steps: [
        "Preview each item in a practice classroom and try a correct, partially correct and blank response where relevant.",
        "Confirm how marks, feedback and results appear to a student. Do not release a score while manual review or a disputed case is unresolved.",
        "If an assessment needs an alternative format or a correction, provide a clear way for students to contact their teacher."
      ]
    }
  ]
},
  {
    slug: 'mcp-integration',
    title: 'Connect AI tools to NeuroClass (MCP)',
    description: 'Let Claude, ChatGPT, Cursor and other AI clients run NeuroClass through the Model Context Protocol.',
    audience: 'Everyone',
    minutes: 4,
    sections: [
      {
        heading: 'What this is',
        paragraphs: ['NeuroClass has a built-in MCP server. Any MCP-capable AI client, from Claude Desktop to ChatGPT’s connectors and Cursor, can call it with a personal access token. The AI then does what you can do in the app: for teachers, create classrooms, publish tests, grade attempts, release results; for students, join a class, list your tests and read released results.'],
        bullets: [
          'The token inherits your role. A teacher token acts as a teacher; a student token acts as a student.',
          'The AI never gets more than your account can do. The same database rules and permission checks apply.',
          'You can revoke a token at any time. Revoked access is rejected.',
        ],
      },
      {
        heading: 'Create a token',
        steps: [
          'Sign in to NeuroClass.',
          'Open the account menu (top right) and choose “Connect AI (MCP)”. You can also go directly to /teacher/integrations or /student/integrations.',
          'Choose Create token, name it after the client that will use it (for example “My laptop — Claude Desktop”), and copy the token it shows. You only see it once.',
        ],
      },
      {
        heading: 'Add it to your AI client',
        paragraphs: ['The Integrations page shows copy-paste ready snippets for Claude Desktop, ChatGPT and Cursor, with your endpoint pre-filled. Replace the placeholder with your token.'],
      },
      {
        heading: 'Tools available',
        bullets: [
          'Shared: whoami, list_my_classrooms',
          'Teacher: create_classroom, get_classroom, list_tests, create_test (optionally publishes), replace_test_questions, publish_test, change_test_status, get_test_results, grade_attempt, release_test_results, list_assignments, create_assignment (optionally publishes), change_assignment_status, list_assignment_submissions, grade_submission',
          'Student: join_classroom, list_my_tests, get_my_result, list_my_assignments, get_my_submission',
        ],
      },
      {
        heading: 'Safety and best practice',
        bullets: [
          'Treat the token like a password. Don’t paste it into a public chat or commit it to source control.',
          'Use one token per client so you can revoke a lost device without affecting the others.',
          'Everything an AI client does through MCP shows up in the audit log and in your usual screens.',
        ],
      },
    ],
  },
  {
    slug: 'getting-started-teachers',
    title: 'Getting started as a teacher',
    description: 'Create your first classroom, invite students with a class code, and find your way around tests, assignments, materials and attendance.',
    audience: 'Teachers',
    minutes: 4,
    sections: [
      {
        heading: 'Create a classroom',
        paragraphs: ['Everything in NeuroClass belongs to a classroom: its roster, tests, assignments, materials and attendance. Students only ever see work from classrooms they have joined.'],
        steps: [
          'Sign in and open Classrooms from the sidebar.',
          'Choose Create classroom and give it a name your students will recognise, such as “Computer Engineering A4”.',
          'NeuroClass generates a six-character class code. Copy it from the classroom card’s menu or from the classroom page.',
        ],
      },
      {
        heading: 'Invite your students',
        paragraphs: [
          'Share the class code in your usual channel: a message, the board, or your learning platform. Students sign up as students, choose Join a class and enter the code. They appear in the Students tab as soon as they join.',
          'The Students tab also shows whether each student has registered Face ID. Face ID is only needed for verified attendance and for tests where you turn on identity checks.',
        ],
      },
      {
        heading: 'Know the classroom tabs',
        bullets: [
          'Students: the roster, with search, email, roll number and Face ID status.',
          'Tests: create, schedule, publish, monitor and grade tests.',
          'Assignments: set work with a due date, accept files or code, and grade submissions.',
          'Materials: upload notes and documents that the class assistant can answer from.',
          'Attendance: open a time-limited session that students confirm from their own devices.',
          'Settings: the class code to share.',
        ],
      },
      {
        heading: 'Where to go next',
        paragraphs: ['Read “Creating and publishing a test” to set up your first assessment, or “How verified attendance works” before your first session.'],
      },
    ],
  },
  {
    slug: 'creating-a-test',
    title: 'How to create and publish an online classroom test',
    description: 'Build a test with objective, written and coding questions, choose its schedule and integrity checks, then grade attempts and release results.',
    audience: 'Teachers',
    minutes: 6,
    sections: [
      {
        heading: 'Start a test',
        paragraphs: ['Open a classroom, choose the Tests tab, then New test. A test moves through four steps: Details, Questions, Security and proctoring, and Review and publish. Nothing is visible to students until you publish.'],
      },
      {
        heading: 'Add questions',
        paragraphs: ['Use single- or multiple-choice, true/false, numerical, fill-in-the-blank, written or coding questions. Collect files through a classroom assignment. Each question has its own marks and optional negative marks.'],
        bullets: [
          'Objective questions are marked automatically on the server when the student submits.',
          'Long answers need teacher review. For uploaded reports and diagrams, use classroom assignments; the exam view does not collect files.',
          'Coding questions run the student’s code against sample and hidden test cases in an isolated code-execution service, never on the main server.',
        ],
      },
      {
        heading: 'Schedule and settings',
        paragraphs: [
          'Set the opening and closing time and the duration. The timer is kept by the server, so refreshing the page or losing connection doesn’t give a student extra time, and answers save automatically as they work.',
          'Under Security and proctoring you choose which checks apply: camera presence, identity verification against Face ID, a liveness check, full-screen mode, tab-switch detection and clipboard blocking. Students see this list before they start.',
        ],
      },
      {
        heading: 'Monitor, grade and release',
        steps: [
          'While a test is live, choose Monitor to see who is taking it and any warnings.',
          'After it closes, open Results to review each attempt, grade written answers and look at the proctoring timeline.',
          'Choose Release results when you’re ready. Students only see fully evaluated attempts.',
        ],
        paragraphs: ['Proctoring warnings are signals to help you review. They never fail a student automatically, and students can appeal a decision.'],
      },
    ],
  },
  {
    slug: 'how-proctoring-works',
    title: 'How proctoring works, and what it doesn’t do',
    description: 'What NeuroClass checks during a proctored test, what is sent to the server, and how teachers and students should treat the signals.',
    audience: 'Everyone',
    minutes: 5,
    sections: [
      {
        heading: 'What is checked',
        bullets: [
          'Presence: whether a face is in view and facing the screen.',
          'Other people: more than one face in view.',
          'Head direction and gaze: looking away for longer than the test allows.',
          'Browser behaviour: leaving full screen, switching tabs and, if enabled, using copy and paste.',
          'Identity: a single photo compared with the student’s registered Face ID, re-checked periodically if the teacher turns that on.',
        ],
      },
      {
        heading: 'What stays on the device',
        paragraphs: [
          'Face presence, head pose and gaze are estimated by a model that runs in the student’s browser. Only numeric signals, such as the number of faces and the head angle, are sent to the server. Video is not recorded or uploaded.',
          'For identity checks, one photo is sent to the server, compared with the stored Face ID template, and the result is recorded. Face ID templates stay on the server and are never sent back to a browser.',
        ],
      },
      {
        heading: 'Signals, not verdicts',
        paragraphs: [
          'Lighting, cameras, disabilities and ordinary movement can all trigger a warning. NeuroClass therefore never fails a student automatically. Teachers see a timeline of events with each attempt, can dismiss or flag them, and students can appeal.',
          'Browser checks can’t see other devices in the room, so proctoring supports a fair exam rather than guaranteeing one.',
        ],
      },
      {
        heading: 'Before a proctored test',
        steps: [
          'Register Face ID once from Settings if the test needs identity checks.',
          'Use a well-lit room and a working camera, and close other apps that use the camera.',
          'Read the list of checks shown before the test starts, and agree only if you’re comfortable to continue.',
        ],
      },
    ],
  },
  {
    slug: 'verified-attendance',
    title: 'How verified attendance works',
    description: 'Open a time-limited attendance session; students confirm from their own phones with location, sign-in and Face ID, and you get a report.',
    audience: 'Everyone',
    minutes: 4,
    sections: [
      {
        heading: 'For teachers: open a session',
        steps: [
          'Open the classroom and choose Attendance, or Attendance in the sidebar.',
          'Choose Use my location. Your position sets the centre of the classroom area.',
          'Pick a radius (50 to 250 metres, or a custom value) and how long the session stays open.',
          'Choose Start session. Students in the class are notified automatically.',
        ],
        paragraphs: ['As students confirm, they appear in the Present list. When you end the session you get a report with present and absent counts that you can download as CSV.'],
      },
      {
        heading: 'For students: confirm you’re present',
        paragraphs: [
          'When a session opens you’ll see a prompt in NeuroClass. Allow location access, then complete Face ID and a short liveness check on your own device. The server records your attendance only if you’re signed in, enrolled in that class, inside the classroom area and your face matches your registered Face ID.',
          'Your teacher’s camera is not used for this method.',
        ],
      },
      {
        heading: 'Other methods',
        bullets: [
          'Classroom camera: the teacher captures a photo of the room or runs a live preview, and recognised students are marked present.',
          'Register faces: a teacher can help a student capture Face ID samples in class.',
        ],
      },
      {
        heading: 'If a record is wrong',
        paragraphs: ['Students can send a correction request, with the date and session, from the class page’s Attendance tab. It is stored with their attendance record. Teachers can also talk to the student directly and re-run attendance if needed.'],
      },
    ],
  },
  {
    slug: 'getting-started-students',
    title: 'Getting started as a student',
    description: 'Join a class with a code, register Face ID, take tests, submit assignments and find your results.',
    audience: 'Students',
    minutes: 4,
    sections: [
      {
        heading: 'Join your class',
        steps: [
          'Create a student account, or sign in.',
          'Choose Join a class and enter the code your teacher gave you.',
          'Follow the steps to register Face ID. You only do this once; it applies to every class.',
        ],
      },
      {
        heading: 'Take a test',
        paragraphs: [
          'Open tests appear on your home page and under Tests. Before you start you’ll see the duration, marks, instructions and exactly which checks are on. The server controls the timer. Watch the save indicator and confirm that the server acknowledged your submission. If the connection drops during submission, reconnect and check your attempt with your teacher.',
          'For coding questions you can run your code against sample cases before you submit.',
        ],
      },
      {
        heading: 'Assignments and materials',
        paragraphs: ['Each class page has Assignments, where you upload files or code before the due date, and Materials, where your teacher shares notes. The class assistant answers questions using only those materials and tells you when they don’t cover your question.'],
      },
      {
        heading: 'Results and history',
        paragraphs: ['Scores appear under Performance and History once your teacher releases them. If you think a result or an attendance record is wrong, you can send an appeal or correction request from the result or the class page.'],
      },
      {
        heading: 'Your data',
        paragraphs: ['You can delete your Face ID data at any time from Settings. Read the privacy policy for what NeuroClass stores and why.'],
      },
    ],
  },
];

export type PublicRoute = { path: string; title: string; description: string; changefreq: 'weekly' | 'monthly' | 'yearly'; priority: number };

export const PUBLIC_ROUTES: PublicRoute[] = [
  { path: '/', title: 'NeuroClass: classroom and learning management system', description: 'Manage classrooms, online tests, coding assignments, attendance and AI-assisted learning materials for teachers and students with NeuroClass.', changefreq: 'weekly', priority: 1 },
  { path: '/download', title: 'Download the NeuroClass mobile app', description: 'Check official NeuroClass app availability for Android and iPhone, or use the classroom website on your phone.', changefreq: 'monthly', priority: 0.7 },
  { path: '/help', title: 'Help and guides', description: 'Step-by-step guides for teachers and students: classrooms, tests, proctoring, attendance and results.', changefreq: 'monthly', priority: 0.8 },
  ...GUIDES.map((g) => ({ path: `/help/${g.slug}`, title: g.title, description: g.description, changefreq: 'monthly' as const, priority: 0.7 })),
  { path: '/about', title: 'About NeuroClass', description: 'Why NeuroClass exists, what it does, and the principles behind its proctoring and attendance features.', changefreq: 'monthly', priority: 0.6 },
  { path: '/contact', title: 'Contact', description: 'How to reach the NeuroClass team for support, privacy requests and feedback.', changefreq: 'yearly', priority: 0.5 },
  { path: '/privacy', title: 'Privacy policy', description: 'What NeuroClass collects, why, who processes it, how long it is kept, cookies and advertising, and your choices.', changefreq: 'yearly', priority: 0.4 },
  { path: '/terms', title: 'Terms of service', description: 'The terms for using NeuroClass as a teacher or student.', changefreq: 'yearly', priority: 0.4 },
];
