import { educationalAiConfig, readSafeGeneratedText } from '../../../../lib/educationalAiSafety';
import { normalizePaperDraft, normalizePaperEvaluation } from '../../../../lib/paperValidation';
import { requireTeacherAi, legacyAiReply, legacyAiFailure } from '../../../../lib/legacyAiGuard';
import { readBoundedObject } from '../../../../lib/boundedRequest';
import { NextRequest } from 'next/server';
import { GoogleGenAI } from "@google/genai";
import { handleOptions } from '../../../../lib/cors';
import { boundedString, parseImageDataUrl } from '../../../../lib/requireAuth';

let aiClient: GoogleGenAI | null = null;

function getAIClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY is not configured');
    aiClient = new GoogleGenAI({ apiKey: key, httpOptions: { headers: { 'User-Agent': 'NeuroClass/1.0' } } });
  }
  return aiClient;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireTeacherAi(req, 'evaluate-test-paper');
    if ('response' in auth) return auth.response;
    const body = await readBoundedObject(req, 8_000_000);
    const studentAnswerSheet = boundedString(body.studentAnswerSheet, 7_000_000);
    const subject = boundedString(body.subject, 160, 'General');
    let analyzedQuestionPaper;
    try {
      analyzedQuestionPaper = normalizePaperDraft(body.analyzedQuestionPaper, subject);
    } catch {
      return legacyAiReply(req, { error: 'A valid reference question paper is required.' }, 400);
    }
    if (!studentAnswerSheet) {
      return legacyAiReply(req, { error: 'Missing student answer sheet.' }, 400);
    }

    const ai = getAIClient();
    const parts: any[] = [];

    let promptText = `
      You are the Master AI Evaluator for NeuroClass.
      Grade the student's submission against the reference Question Paper.
      Reference Question Paper: ${JSON.stringify(analyzedQuestionPaper)}
      Subject: ${subject || 'General'}

      Output strictly JSON:
      {
        "totalMarksObtained": 85,
        "totalMarksPossible": 100,
        "percentage": 85,
        "grade": "A",
        "overallFeedback": "Excellent analytical rigor.",
        "strengths": ["Clear step-by-step mathematical proofs"],
        "weaknesses": ["Minor arithmetic slip in final step"],
        "improvementSuggestions": ["Review wave packet boundary conditions"],
        "questionEvaluations": [
          {
            "questionNumber": "Q1",
            "marksAllocated": 10,
            "marksAwarded": 9,
            "feedback": "Great logic.",
            "studentResponseSummary": "Accurate derivation."
          }
        ]
      }
    `;

    if (studentAnswerSheet.startsWith('data:')) {
      const image = parseImageDataUrl(studentAnswerSheet);
      if (!image) return legacyAiReply(req, { error: 'Only bounded PNG, JPEG, or WebP answer-sheet images are accepted.' }, 400);
      parts.push({ inlineData: image });
    } else {
      promptText += `\n\n--- STUDENT ANSWER SHEET ---\n${studentAnswerSheet}`;
    }

    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: { parts },
      config: { ...educationalAiConfig(),
        responseMimeType: "application/json",
        temperature: 0.2
      }
    });

    const responseText = readSafeGeneratedText(response);
    const cleaned = responseText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    const result = JSON.parse(cleaned);
    if (!result || typeof result !== 'object' || !Array.isArray(result.questionEvaluations)) throw new Error('Evaluation engine returned an invalid grading structure');
    return legacyAiReply(req, normalizePaperEvaluation(analyzedQuestionPaper.questions, result));

  } catch (err: any) {
    return legacyAiFailure(req, err, 'Evaluation engine failed.');
  }
}

export async function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
