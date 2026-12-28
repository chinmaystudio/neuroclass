import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const generateContent = vi.hoisted(()=>vi.fn());
vi.mock('@google/genai',()=>({GoogleGenAI:class {models={generateContent}}}));
import { aiGenerationService } from '../../services/aiGenerationService';
import { AiSafetyBlockedError } from '../../lib/educationalAiSafety';
const inputs=[
 {name:'test generation',run:()=>aiGenerationService.generateTest({topic:'Arithmetic',subject:'Math',difficulty:'Easy',questionCount:1,durationMins:5,totalMarks:1}),response:{questions:[{text:'1+1',correctAnswer:'2'}]}},
 {name:'assignment generation',run:()=>aiGenerationService.generateAssignment({topic:'Arithmetic',subject:'Math',difficulty:'Easy',totalMarks:1}),response:{title:'Practice'}},
 {name:'project idea',run:()=>aiGenerationService.generateProjectIdea({category:'Education',target:'Students',skills:'Python',constraints:'Local practice',impact:'Learning'}),response:{title:'Practice'}},
 {name:'classroom answer',run:()=>aiGenerationService.answerClassroomQuestion({question:'What is 1+1?',context:'Source: Addition',history:[]}),response:{answer:'2',confidence:'high',citations:[{source:'Addition',reason:'Arithmetic'}]}},
];
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv('GEMINI_API_KEY','synthetic-only-not-a-real-key');});
afterEach(()=>vi.unstubAllEnvs());
describe('all AI generation services enforce content safety',()=>{
 for(const fixture of inputs){
   it(`${fixture.name}: sets filters and uses validated response`,async()=>{
     generateContent.mockResolvedValueOnce({candidates:[{finishReason:'STOP'}],text:JSON.stringify(fixture.response)});
     expect(await fixture.run()).toBeTruthy();
     const config=generateContent.mock.calls[0][0].config;
     expect(config.safetySettings).toHaveLength(4);
     expect(config.safetySettings.every((s:any)=>s.threshold==='BLOCK_MEDIUM_AND_ABOVE')).toBe(true);
     expect(config.systemInstruction).toContain('mixed-age classroom');
   });
   it(`${fixture.name}: never returns safety-blocked partial text`,async()=>{
     generateContent.mockResolvedValueOnce({candidates:[{finishReason:'SAFETY'}],get text(){throw new Error('PRIVATE_TEXT');}});
     await expect(fixture.run()).rejects.toBeInstanceOf(AiSafetyBlockedError);
   });
 }
});
