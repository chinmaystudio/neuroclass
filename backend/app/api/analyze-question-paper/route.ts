import { educationalAiConfig, readSafeGeneratedText } from '../../../lib/educationalAiSafety';
import { normalizePaperDraft } from '../../../lib/paperValidation';
import { requireTeacherAi, legacyAiReply, legacyAiFailure } from '../../../lib/legacyAiGuard';
import { readBoundedObject } from '../../../lib/boundedRequest';
import { NextRequest } from 'next/server';
import { GoogleGenAI } from "@google/genai";
import { handleOptions } from '../../../lib/cors';
import { boundedString, parseImageDataUrl } from '../../../lib/requireAuth';

let aiClient: GoogleGenAI | null = null;

function getAIClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY is not configured');
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'NeuroClass/1.0' } }
    });
  }
  return aiClient;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireTeacherAi(req, 'question-paper');
    if ('response' in auth) return auth.response;
    const body = await readBoundedObject(req, 8_000_000);
    const questionPaper = boundedString(body.questionPaper, 7_000_000);
    const subject = boundedString(body.subject, 160, 'General');
    
    if (!questionPaper) {
      return legacyAiReply(req, { error: "Missing question paper content." }, 400);
    }

    const ai = getAIClient();
    const parts: any[] = [];

    let promptText = `
      You are the Elite AI Question Paper Analyst and OCR digitizer for NeuroClass.
      YOUR TASK is to:
      1. Parse the uploaded question paper.
      2. Identify and list every single question in the paper.
      3. For each question, extract: question number, exact question text, marks allocated, and concise answer key.

      Format strictly as JSON matching this schema:
      {
        "title": "Extracted Exam Title",
        "subject": "${subject || 'General'}",
        "totalMarks": 100,
        "questions": [
          {
            "number": "Q1",
            "text": "Full question statement",
            "marks": 10,
            "expectedAnswer": "Model solution points"
          }
        ]
      }
    `;

    if (questionPaper.startsWith('data:')) {
      const image = parseImageDataUrl(questionPaper);
      if (!image) return legacyAiReply(req, { error: 'Only bounded PNG, JPEG, or WebP question-paper images are accepted.' }, 400);
      parts.push({ inlineData: image });
    } else {
      promptText += `\n\n--- QUESTION PAPER CONTENT ---\n${questionPaper}`;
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
    const cleaned = responseText.trim().replace(/^```json/, '').replace(/```$/, '');
    
    return legacyAiReply(req, normalizePaperDraft(JSON.parse(cleaned), subject));

  } catch (err: any) {
    return legacyAiFailure(req, err, 'Failed to analyze question paper.');
  }
}

export async function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}
