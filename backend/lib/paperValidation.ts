type PaperQuestion = { questionNumber: string; questionText: string; maxMarks: number; expectedAnswerSummary: string };
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const list = (value: unknown) => Array.isArray(value) ? value.slice(0, 20).map(item => text(item, 500)).filter(Boolean) : [];

/** AI extraction is only a draft. Reject malformed or duplicate source items. */
export function normalizePaperDraft(raw: any, fallbackSubject: string) {
  if (!raw || !Array.isArray(raw.questions) || raw.questions.length < 1 || raw.questions.length > 200) {
    throw new Error('Invalid question paper draft.');
  }
  const seen = new Set<string>();
  const questions: PaperQuestion[] = raw.questions.map((item: any) => {
    const questionNumber = text(item?.questionNumber ?? item?.number, 40);
    const questionText = text(item?.questionText ?? item?.text, 2000);
    const maxMarks = item?.maxMarks ?? item?.marks;
    if (!questionNumber || !questionText || seen.has(questionNumber) || !Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) {
      throw new Error('Invalid or duplicate question paper item.');
    }
    seen.add(questionNumber);
    return { questionNumber, questionText, maxMarks, expectedAnswerSummary: text(item?.expectedAnswerSummary ?? item?.expectedAnswer, 2500) };
  });
  const totalMarks = questions.reduce((sum, item) => sum + item.maxMarks, 0);
  if (totalMarks > 100_000) throw new Error('Question paper total is too large.');
  return { title: text(raw.title, 240) || 'Uploaded question paper', subject: text(raw.subject, 160) || fallbackSubject, totalMarks, questions };
}

export function normalizePaperEvaluation(questions: Array<Pick<PaperQuestion, 'questionNumber' | 'maxMarks'>>, raw: any) {
  const expected = new Map(questions.map(q => [q.questionNumber, q.maxMarks]));
  if (!questions.length || expected.size !== questions.length || questions.some(q => !q.questionNumber || !Number.isFinite(q.maxMarks) || q.maxMarks <= 0 || q.maxMarks > 1000) ||
      !Array.isArray(raw?.questionEvaluations) || raw.questionEvaluations.length !== questions.length) {
    throw new Error('Invalid or incomplete question evaluation.');
  }
  const totalMarksPossible = questions.reduce((sum, q) => sum + q.maxMarks, 0);
  const seen = new Set<string>();
  const questionEvaluations = raw.questionEvaluations.map((item: any) => {
    const questionNumber = item?.questionNumber;
    const marksAllocated = expected.get(questionNumber);
    if (marksAllocated === undefined || seen.has(questionNumber) || !Number.isFinite(item.marksAwarded) || item.marksAwarded < 0 || item.marksAwarded > marksAllocated) {
      throw new Error('Invalid question score.');
    }
    seen.add(questionNumber);
    return { questionNumber, marksAllocated, marksAwarded: item.marksAwarded as number, feedback: text(item.feedback, 2000), studentResponseSummary: text(item.studentResponseSummary, 2000) };
  });
  const totalMarksObtained = questionEvaluations.reduce((sum: number, item: { marksAwarded: number }) => sum + item.marksAwarded, 0);
  return {
    totalMarksObtained, totalMarksPossible, percentage: Math.round(totalMarksObtained / totalMarksPossible * 100),
    grade: 'Review required', overallFeedback: text(raw.overallFeedback, 3000),
    strengths: list(raw.strengths), weaknesses: list(raw.weaknesses), improvementSuggestions: list(raw.improvementSuggestions), questionEvaluations,
  };
}