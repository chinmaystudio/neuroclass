/**
 * Public, indexable pages. Plain data (no React) so the build step can read it
 * to write the sitemap and per-page <head> tags. Keep every statement true to
 * what the product actually does.
 */

export type Section = { heading: string; paragraphs?: string[]; steps?: string[]; bullets?: string[] };
export type Guide = { slug: string; title: string; description: string; audience: 'Teachers' | 'Students' | 'Everyone'; minutes: number; sections: Section[] };

export const OFFICIAL_YOUTUBE_CHANNEL = 'https://www.youtube.com/@NeuroClassAIClassroom';

export const GUIDES: Guide[] = [
  {
    slug: 'engineering-college-internal-assessments-india',
    title: 'Online internal assessments and coding practicals for Indian engineering colleges',
    description: 'A practical NeuroClass workflow for B.Tech and diploma faculty: plan an internal test, check a programming lab, collect assignments and review marks fairly.',
    audience: 'Teachers',
    minutes: 6,
    sections: [
      {
        heading: 'Plan an internal assessment around the learning outcome',
        paragraphs: [
          'A class test, programming practical and lab assignment measure different skills. For example, a first-year programming class might use a short objective test to check loops and functions, a timed coding task to test implementation, and a lab-record assignment to assess explanation and documentation. Treat these as examples, not a university-prescribed marking scheme.',
          'NeuroClass is an independent AI-assisted classroom platform developed in Pune, India. It is not affiliated with an examination board, AICTE, or a university. Follow the course and institution rules for marks, examination integrity and accessibility.'
        ]
      },
      {
        heading: 'Example: a 25-mark programming practical',
        bullets: [
          '5 marks: short conceptual questions on the topic.',
          '15 marks: one coding task with clear input, output, constraints and examples. Try sample cases before publishing; configure trusted hidden-case grading if available or review code manually.',
          '5 marks: an explanation of the approach and limitations, reviewed by the teacher.'
        ],
        paragraphs: ['Explain the rubric before the test. Keep practice samples separate from hidden grading cases. Do not treat browser-only previews as trusted final grades. If the judge is unavailable, communicate a fair manual-review or rescheduling plan.']
      },
      {
        heading: 'Ready-to-adapt Python lab test: loops and lists',
        paragraphs: [
          'Here is an original example teachers can adapt to a 30-minute practice or internal assessment. Publish the problem and marking criteria, but write separate unseen cases for final grading.',
          'Coding problem: given an integer n (1 to 1000), followed by n space-separated integers between -10000 and 10000, print the sum of the positive even integers. Print 0 if none qualify. Example input: 5 followed by -2 3 4 0 8; expected output: 12. Another example: 3 followed by -1 1 3; expected output: 0.'
        ],
        bullets: [
          'Concept questions (5 marks): explain the difference between a list and a loop; explain why a condition checking both positivity and divisibility by two is needed.',
          'Coding task (15 marks): input parsing (3), correct positivity and even-number checks (5), accumulation and output (4), handling a list with no qualifying values (3). Consider negative values, zero, repeated values and the maximum permitted input size when designing unseen cases.',
          'Written explanation (5 marks): describe the algorithm (3) and explain time and space usage in your chosen implementation (2). Review reasoning manually; use an approved alternative if automatic grading is unavailable.'
        ]
      },
      {
        heading: 'Prepare a classroom test in NeuroClass',
        steps: [
          'Create a classroom for the subject or lab batch and share its join code with enrolled students.',
          'Create the test, choose question types and enter the marking scheme, start time and duration. Confirm the displayed schedule with students in Indian Standard Time (IST).',
          'Preview the test from a synthetic practice account and verify supported coding languages and sample cases before relying on automatic grading.',
          'Explain any identity or proctoring checks and permitted resources before the attempt. Arrange an institution-approved alternative for students who cannot use a camera or compatible device.',
          'Publish only when the instructions, timing and grading method are final. Use the teacher monitor to review attempts and release marks after reviewing exceptions.'
        ]
      },
      {
        heading: 'Handle connectivity and device limitations fairly',
        paragraphs: [
          'For computer-lab practicals, test the network and browsers on a small practice batch first. Tell students to check the save and submission acknowledgment. If a connection drops, reconnect and verify the saved state before continuing or resubmitting.',
          'Do not automatically penalise students for a failed upload, camera issue or network interruption. Review the relevant attempt and use a correction, manual review or make-up assessment under your institution rules.'
        ]
      },
      {
        heading: 'Use assignments for lab records and project submissions',
        paragraphs: ['Set a due date and a clear submission format. For a lab record, request the program, explanation and permitted files rather than asking students to copy the sample answer. For a team project, tell students what must be submitted individually and what is shared group work. Review the submissions and give feedback before releasing results.']
      }
    ]
  },
  {
    slug: 'agentic-classroom',
    title: 'AI-assisted classroom management with NeuroClass',
    description: 'Understand the NeuroClass agentic classroom workflow: class materials, cited AI tutoring, teacher-managed assessments and role-scoped MCP connections.',
    audience: 'Everyone',
    minutes: 5,
    sections: [
      {
        heading: 'What is an agentic classroom?',
        paragraphs: [
          'In NeuroClass, an agentic classroom means a teacher-managed digital class where an AI assistant can help with suitable tasks. A classroom has its own join code, roster, tests, assignments, attendance and teacher-provided learning materials. It is not an autonomous teacher or a school administration system.',
          'NeuroClass is the web application described on the official About page. Teachers and students sign in separately, and the classroom role determines which records and actions they can access.'
        ]
      },
      {
        heading: 'Use classroom materials with the AI tutor',
        steps: [
          'Create a classroom and share its join code with students.',
          'Upload relevant class notes or learning materials. Check that the uploaded content is available in the class before asking questions about it.',
          'Ask the classroom assistant a specific question about those materials. Review its answer and source references against the original document.',
          'If the materials do not cover the question, ask the teacher for clarification or additional reading.'
        ]
      },
      {
        heading: 'Connect a compatible AI agent through MCP',
        paragraphs: [
          'Connect ChatGPT or Claude with OAuth from Integrations. After approval, students can check their classroom and assessment schedules. Teachers can grant additional access for assessment management and grading.',
          'An agent does not gain administrator rights. Tools still require valid authentication, role permissions and classroom access. Revoke tokens that are no longer needed. Read the MCP integration guide for client setup and the exact tool list.'
        ]
      },
      {
        heading: 'Decisions remain with people',
        bullets: [
          'Check AI answers for accuracy and confirm that a cited passage supports them.',
          'Review questions, assignments and grades before publishing; an AI agent acting through a teacher token can make changes, so do not grant tokens casually.',
          'Proctoring signals and face matches can be wrong. A teacher reviews the evidence and can consider corrections or appeals.'
        ]
      },
      {
        heading: 'When this workflow is useful',
        paragraphs: ['For a programming class, use the materials tutor for explanations, a due-date assignment for practice, and a timed browser coding exam for assessment. Use the MCP integration only when your chosen client supports its transport and authentication.']
      }
    ]
  },
  {
    slug: 'classroom-assignments',
    title: 'Create and submit classroom assignments',
    description: 'Use NeuroClass assignments for text, file, document, coding or mixed submissions, with due dates, feedback and teacher review.',
    audience: 'Everyone',
    minutes: 5,
    sections: [
      {
        heading: 'Assignment or timed test?',
        paragraphs: ['An assignment is work that students complete and submit against instructions and a due date. A test is a scheduled exam with a server-controlled timer. Use an assignment for reports, diagrams, source code and multi-day lab work; use a test for a timed assessment.']
      },
      {
        heading: 'For teachers: set the submission format',
        steps: [
          'Open the classroom Assignments tab and create an assignment. Write the instructions, date and maximum marks.',
          'Choose text, file, document, coding or mixed submission. For uploads, set accepted file types, file size and number limits. For coding, choose languages and add test cases where appropriate.',
          'Decide the resubmission and late-work policy. Publish when the instructions are ready, then check a practice submission.'
        ]
      },
      {
        heading: 'For students: submit work',
        steps: [
          'Open the assignment in the enrolled classroom and check the requirements and due date.',
          'Enter the text or code, or add the accepted files. Use allowed resubmission only if the teacher enabled it.',
          'Confirm that the submitted work appears in your assignment view. If your connection failed, reconnect and check the status before attempting again.'
        ]
      },
      {
        heading: 'Review code and give feedback',
        paragraphs: [
          'The browser IDE supports editing and sample previews for Python and JavaScript. Other languages and automatic hidden-case evaluation depend on an available configured trusted runner. A successful sample run does not establish that every hidden case passes.',
          'Use the submissions view to inspect work, enter grades and provide feedback. A runner failure is not evidence of an incorrect solution. Keep unresolved grading for teacher review.'
        ]
      }
    ]
  },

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
        "Use a coding exam when you need a timed attempt and executable cases. For a multi-day lab or work that needs a report, use a classroom assignment instead. The browser editor supports local sample and custom-input previews for Python and JavaScript. Other languages and authoritative hidden-case evaluation require an available configured trusted runner. Local preview output is not an official grade."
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
    description: 'Connect a compatible hosted AI client to NeuroClass using OAuth and role-scoped MCP tools.',
    audience: 'Everyone',
    minutes: 4,
    sections: [
      {
        heading: 'What this is',
        paragraphs: ['NeuroClass has a remote MCP server. Supported ChatGPT and Claude clients connect with OAuth, and compatible legacy clients may use private Bearer credentials. Client support varies by plan and workspace. Teachers can request classroom and assessment management, plus access to student submissions and grading. Student OAuth accounts remain read-only.'],
        bullets: [
          'The token inherits your role. A teacher token acts as a teacher; a student token acts as a student.',
          'The MCP tools remain limited by the signed-in account role and classroom permissions. Only the documented tool actions are available.',
          'You can revoke a token from Integrations. Revocation is checked on every new MCP request.',
        ],
      },
      {
        heading: 'Copy one prompt',
        steps: [
          'In Connect AI, select ChatGPT or Claude. Copy the guided setup prompt and paste it in the selected app. Where supported, the app can fill in its connector settings in its own browser. Review warnings and approve the requested permissions yourself. Choose Copy without browser access to skip browser help.',
          'If your chat cannot add a connector, expand manual setup and choose Copy URL and open settings in NeuroClass. Add a custom connector in Claude or a custom MCP server in ChatGPT, paste the copied URL and choose OAuth. Your plan or workspace may restrict this option.',
          'Teachers can optionally include classroom names in the prompt. Review the names before pasting. This shares a copy with the chat and does not give it access to your account.',
        ],
      },
      {
        heading: 'Create a token (legacy compatible clients)',
        steps: [
          'Sign in to NeuroClass.',
          'Open the account menu (top right) and choose “Connect AI (MCP)”. You can also go directly to /teacher/integrations or /student/integrations.',
          'Choose Create token, name it after the client that will use it (for example “My private MCP client”), and copy the token it shows. You only see it once.',
        ],
      },
      {
        heading: 'Add it to your AI client',
        paragraphs: ['For ChatGPT and Claude, use the public OAuth MCP endpoint https://neuroclass-swart.vercel.app/api/mcp/directory and automatic OAuth registration. If your app asks for a public client ID instead, use the matching one in Integrations. Leave the client secret blank. For legacy clients only, use the separate personal-token endpoint and enter the secret in the trusted credentials field. A token ID is a reference, not a credential. A public directory listing is separate from custom connector setup.'],
      },
      {
        heading: 'Tools available',
        bullets: [
          'OAuth: list_classrooms, list_tests and list_assignments. Teacher permissions unlock classroom and assessment management, submission review and grading after consent.',
          'Legacy personal-token tools: whoami, list_my_classrooms',
          'Legacy teacher: create_classroom, get_classroom, list_tests, create_test (optionally publishes), replace_test_questions, publish_test, change_test_status, get_test_results, grade_attempt, release_test_results, list_assignments, create_assignment (optionally publishes), change_assignment_status, list_assignment_submissions, grade_submission',
          'Legacy student: join_classroom, list_my_tests, get_my_result, list_my_assignments, get_my_submission',
        ],
      },
      {
        heading: 'Safety and best practice',
        bullets: [
          'Treat the token like a password. Don’t paste it into any AI chat or commit it to source control.',
          'Use one token per client so you can revoke a lost device without affecting the others.',
          'Review any agent-made changes in your normal NeuroClass screens. Confirm publishing, grading and other consequential actions before asking a client to run them.',
        ],
      },
    ],
  },
  {
    slug: 'getting-started-teachers',
    title: 'Create a classroom and share a class code',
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
          'Coding questions use a browser IDE for editing and Python or JavaScript local previews. Automatic hidden-case evaluation requires an available trusted runner; student preview output is not trusted as a grade.',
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
    title: 'NeuroClass student login and how to join a class',
    description: 'Sign in to NeuroClass, enter your six-character class code and find your tests, assignments and results. Get help with a missing class or a rejected code.',
    audience: 'Students',
    minutes: 4,
    sections: [
      {
        heading: 'Sign in to NeuroClass as a student',
        paragraphs: [
          'On the NeuroClass home page, choose Sign in. Use Continue with Google or the email and password for your student account. If this is your first visit, choose Create an account and select “I’m a student”.',
          'If you forgot your password, select “Forgot your password?” on the sign-in form. Open the recovery email in the same browser profile where you requested it.',
        ],
      },
      {
        heading: 'Join a class with a six-character code',
        steps: [
          'Open Classes and select Join a class. Enter the six characters your teacher shared, without extra spaces.',
          'Enter your name and the roll number or student ID your teacher uses for the class.',
          'Choose Join without Face ID for ordinary classroom access. Register Face ID if you need verified attendance or a test with identity checks.',
          'Open Classes again and select the classroom to see its tests, assignments and materials.',
        ],
      },
      {
        heading: 'What if my class code does not work?',
        bullets: [
          'If you only have a roll number, ask your teacher for the class code. Every student in the same classroom uses that code. Your roll number identifies you individually.',
          'If the code is rejected, ask your teacher to check the current code in the settings for your section. Share any error message privately.',
          'If a class you previously joined is missing, check that you used the same account as before. Ask your teacher to check the Students tab before creating another account.',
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
  { path: '/', title: 'NeuroClass AI Classroom | Online Tests, Assignments & Coding IDE', description: 'Sign in to NeuroClass AI Classroom to join a class with a code, create online tests, run coding exams in a browser IDE and manage assignments and attendance.', changefreq: 'weekly', priority: 1 },
  { path: '/download', title: 'Download the NeuroClass mobile app', description: 'Check official NeuroClass app availability for Android and iPhone, or use the classroom website on your phone.', changefreq: 'monthly', priority: 0.7 },
  { path: '/help', title: 'Help and guides', description: 'Step-by-step guides for teachers and students: classrooms, tests, proctoring, attendance and results.', changefreq: 'monthly', priority: 0.8 },
  ...GUIDES.map((g) => ({ path: `/help/${g.slug}`, title: g.title, description: g.description, changefreq: 'monthly' as const, priority: 0.7 })),
  { path: '/about', title: 'About NeuroClass AI Classroom', description: 'Meet the independent student-led NeuroClass project from Pune, India, and explore its classroom, assessment, coding IDE and teacher-reviewed AI workflows.', changefreq: 'monthly', priority: 0.6 },
  { path: '/contact', title: 'Contact', description: 'How to reach the NeuroClass team for support, privacy requests and feedback.', changefreq: 'yearly', priority: 0.5 },
  { path: '/privacy', title: 'Privacy policy', description: 'What NeuroClass collects, why, who processes it, how long it is kept, cookies and advertising, and your choices.', changefreq: 'yearly', priority: 0.4 },
  { path: '/terms', title: 'Terms of service', description: 'The terms for using NeuroClass as a teacher or student.', changefreq: 'yearly', priority: 0.4 },
];
