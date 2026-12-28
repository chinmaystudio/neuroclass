import { describe, expect, it } from 'vitest';
import { educationalAiConfig, readSafeGeneratedText, AiSafetyBlockedError } from '../../lib/educationalAiSafety';

describe('educational Gemini content boundary', () => {
  it('requests all four supported adjustable filters per request without relying on defaults', () => {
    const config = educationalAiConfig();
    expect(config.safetySettings?.map(s=>s.category)).toEqual(['HARM_CATEGORY_HARASSMENT','HARM_CATEGORY_HATE_SPEECH','HARM_CATEGORY_SEXUALLY_EXPLICIT','HARM_CATEGORY_DANGEROUS_CONTENT']);
    expect(config.safetySettings?.every(s=>s.threshold === 'BLOCK_MEDIUM_AND_ABOVE')).toBe(true);
    expect(config.systemInstruction).toContain('mixed-age classroom');
    expect(educationalAiConfig().safetySettings).not.toBe(config.safetySettings);
  });
  it('returns text only after successful completion, without exposing safety metadata', () => {
    expect(readSafeGeneratedText({candidates:[{finishReason:'STOP'}],text:'{"answer":"2"}'} as any)).toBe('{"answer":"2"}');
  });
  it.each(['SAFETY','BLOCKLIST','PROHIBITED_CONTENT','SPII','RECITATION'])('rejects candidate %s even if partial text exists', finishReason => {
    const response={candidates:[{finishReason}], get text(){ throw new Error('PRIVATE_OUTPUT_SHOULD_NOT_BE_READ'); }};
    expect(()=>readSafeGeneratedText(response as any)).toThrow(AiSafetyBlockedError);
  });
  it('rejects blocked prompts and unsafe candidates before reading text', () => {
    const prompt={promptFeedback:{blockReason:'SAFETY'},candidates:[{finishReason:'STOP'}],get text(){throw new Error('PRIVATE_PROMPT');}};
    expect(()=>readSafeGeneratedText(prompt as any)).toThrow(AiSafetyBlockedError);
    expect(()=>readSafeGeneratedText({candidates:[{finishReason:'STOP',safetyRatings:[{blocked:true}]}],text:'private'} as any)).toThrow(AiSafetyBlockedError);
  });
  it.each([{}, {candidates:[]}, {candidates:[{finishReason:'MAX_TOKENS'}],text:'partial'}, {candidates:[{finishReason:'STOP'}],text:''}, {candidates:[{finishReason:'STOP'},{finishReason:'STOP'}],text:'ambiguous'}])('fails closed on missing or incomplete responses', response => {
    expect(()=>readSafeGeneratedText(response as any)).toThrow(/AI response was (incomplete|empty)/);
  });
});
