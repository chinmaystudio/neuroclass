import { educationalAiConfig, readSafeGeneratedText } from '../../../../lib/educationalAiSafety';
import { requireTeacherAi, legacyAiReply, legacyAiFailure } from '../../../../lib/legacyAiGuard';
import { readBoundedObject } from '../../../../lib/boundedRequest';
import { NextRequest } from 'next/server';
import { GoogleGenAI } from "@google/genai";
import { handleOptions } from '../../../../lib/cors';
import { boundedString, parseImageDataUrl } from '../../../../lib/requireAuth';
import { validateRubricScores } from '../../../../lib/rubricValidation';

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
    const auth = await requireTeacherAi(req, 'evaluate-assignment');
    if ('response' in auth) return auth.response;
    const body = await readBoundedObject(req, 8_000_000);
    const assignmentDescription = boundedString(body.assignmentDescription, 8_000);
    const subject = boundedString(body.subject, 160, 'General');
    const studentSubmission = boundedString(body.studentSubmission, 7_000_000);
    const rubric = Array.isArray(body.rubric) ? body.rubric.slice(0, 20).map((item: any) => ({ name: boundedString(item?.name, 120), maxMarks: Math.max(0, Math.min(1000, Number(item?.maxMarks) || 0)) })).filter((item: any) => item.name && item.maxMarks > 0) : [];
    if (!rubric.length || new Set(rubric.map((r: any) => r.name)).size !== rubric.length || rubric.reduce((sum: number, item: any) => sum + item.maxMarks, 0) <= 0) {
      return legacyAiReply(req, { error: 'A valid grading rubric is required.' }, 400);
    }
    
    if (!studentSubmission) {
      return legacyAiReply(req, { error: "Missing student assignment submission." }, 400);
    }

    const ai = getAIClient();
    const parts: any[] = [];

    let promptText = `
      You are the NeuroClass AI Assignment & Rubric Grading Agent.
      Assignment: ${assignmentDescription || 'General Assignment'}
      Rubric Parameters: ${JSON.stringify(rubric)}

      Output strictly JSON:
      {
        "finalGrade": "A",
        "overallJustification": "Outstanding structured research.",
        "criteriaScores": [
          {
            "name": "Content Quality",
            "maxMarks": 30,
            "scoreObtained": 28,
            "justification": "Original insights."
          }
        ],
        "plagiarismScore": 2,
        "plagiarismDetails": "Original student submission.",
        "improvementSuggestions": ["Incorporate more primary sources."]
      }
    `;

    if (studentSubmission.startsWith('data:')) {
      const image = parseImageDataUrl(studentSubmission);
      if (!image) return legacyAiReply(req, { error: 'Only bounded PNG, JPEG, or WebP image submissions are accepted.' }, 400);
      parts.push({ inlineData: image });
    } else {
      promptText += `\n\n--- STUDENT SUBMISSION ---\n${studentSubmission}`;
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
    if (!result || typeof result !== 'object' || !Array.isArray(result.criteriaScores)) throw new Error('Assignment evaluator returned an invalid rubric structure');
    const validated = validateRubricScores(rubric, result.criteriaScores);
    return legacyAiReply(req, {
      ...validated, finalGrade: 'Review required',
      overallJustification: boundedString(result.overallJustification, 3000),
      plagiarismScore: null, plagiarismDetails: 'No independent plagiarism check was performed.',
      improvementSuggestions: Array.isArray(result.improvementSuggestions)
        ? result.improvementSuggestions.slice(0, 20).map((item: unknown) => boundedString(item, 500)).filter(Boolean) : [],
    });

  } catch (err: any) {
    return legacyAiFailure(req, err, 'Assignment grading failed.');
  }
}

export async function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
