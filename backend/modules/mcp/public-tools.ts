/**
 * Directory connector capability allowlist. Never pass raw legacy tool
 * results, full-access PATs or learner records to an OAuth client.
 * This module is not exposed as an HTTP route until OAuth is qualified.
 */
import { z } from 'zod';
import { ApiError, parse, forbidden, type AuthedUser } from '../core/http';
import { questionInputSchema } from '../assessments/domain';
import { callTool, roleOfUser } from './tools';
import { MANAGEMENT_SCOPES, managementDefinitions, isManagementTool, callManagementTool } from './teacher-management';

export const DIRECTORY_SCOPES = ['classrooms:read', 'assessments:read', 'drafts:write', ...MANAGEMENT_SCOPES] as const;
type Scope = typeof DIRECTORY_SCOPES[number];
type Role = 'teacher' | 'student';
export type DirectoryGrant = { user: AuthedUser; scopes: readonly Scope[] };
type Json = Record<string, unknown>;
const uuid = z.string().uuid();
const classInput = z.object({ classroom_id: uuid }).strict();
const empty = z.object({}).strict();
const testInput = z.object({
  classroom_id: uuid, title: z.string().trim().min(3).max(250),
  durationMinutes: z.number().int().min(1).max(600),
  examMode: z.enum(['standard','coding']).default('standard'),
  instructions: z.string().max(10000).optional(),
  questions: z.array(questionInputSchema).min(1).max(50),
}).strict().superRefine((v,ctx) => {
  if (v.examMode === 'coding' && !v.questions.some(q => q.type === 'coding')) {
    ctx.addIssue({code:'custom', path:['questions'], message:'A coding test must have a coding question.'});
  }
  if (v.questions.some(q => q.id || q.testCases.some(c => c.id))) {
    ctx.addIssue({code:'custom', path:['questions'], message:'Drafts must use new questions and cases.'});
  }
});
const assignmentInput = z.object({
  classroom_id: uuid, title: z.string().trim().min(3).max(250),
  description: z.string().max(5000).optional(),
  instructions: z.string().max(10000).optional(),
  assignmentType: z.enum(['text','file','document']).default('text'),
  totalMarks: z.number().min(0).max(1000).default(100),
  dueAt: z.string().datetime({offset:true}).optional(),
}).strict();

const idSchema = { type:'string', format:'uuid' };
const obj = (properties:Json, required:string[]) => ({ type:'object', properties, required, additionalProperties:false });
const string = (maxLength:number) => ({type:'string',maxLength});
const annotation = (title:string, readOnlyHint:boolean) => ({
  title, readOnlyHint, destructiveHint:false, idempotentHint:readOnlyHint, openWorldHint:false,
});
type Tool = {
  name:string; description:string; inputSchema:Json; annotations:ReturnType<typeof annotation>;
  scope:Scope; roles:readonly Role[];
};
const allRoles = ['teacher','student'] as const;
const teachers = ['teacher'] as const;
const schemaQuestion = {
  type:'object',
  description:'New question; MCQ options use text/isCorrect. Coding questions need languages and input/expectedOutput test cases.',
  required:['type','prompt'],
  additionalProperties:false,
  properties:{
    type:{type:'string',enum:['mcq','multiple_select','true_false','numerical','short_answer','long_answer','fill_blank','file_upload','coding']},
    prompt:string(20000), marks:{type:'number',minimum:0,maximum:1000},
    options:{type:'array',maxItems:12,items:obj({text:string(4000),isCorrect:{type:'boolean'}},['text','isCorrect'])},
    acceptedAnswers:{type:'array',maxItems:20,items:string(2000)},
    numericAnswer:{type:'number'}, numericTolerance:{type:'number',minimum:0},
    modelAnswer:string(20000), explanation:string(10000),
    coding:obj({languages:{type:'array',minItems:1,items:{type:'string'}},starterCode:{type:'object',additionalProperties:string(20000)},timeLimitMs:{type:'integer',minimum:500,maximum:10000},memoryLimitMb:{type:'integer',minimum:32,maximum:512}},['languages']),
    testCases:{type:'array',maxItems:50,items:obj({input:string(65536),expectedOutput:string(65536),isHidden:{type:'boolean'},weight:{type:'number',minimum:0.01,maximum:100}},['input','expectedOutput'])},
  },
};
const TOOLS: readonly Tool[] = [
  { name:'list_classrooms', description:'List your own teaching classrooms or enrolled classrooms. Does not return rosters or join codes.', inputSchema:obj({},[]), annotations:annotation('List my classrooms',true), scope:'classrooms:read', roles:allRoles },
  { name:'list_tests', description:'List assessment titles, schedules and availability for an accessible classroom. Does not read questions, attempts, grades or answer keys.', inputSchema:obj({classroom_id:idSchema},['classroom_id']), annotations:annotation('List classroom tests',true), scope:'assessments:read', roles:allRoles },
  { name:'list_assignments', description:'List assignment titles, types, due dates and status in an accessible classroom. Does not read student submissions or scores.', inputSchema:obj({classroom_id:idSchema},['classroom_id']), annotations:annotation('List classroom assignments',true), scope:'assessments:read', roles:allRoles },
  { name:'create_test_draft', description:'Teacher only. Create a new unpublished test with questions. Review it on NeuroClass before publishing. Will not notify students, publish, grade, or change an existing exam.', inputSchema:obj({classroom_id:idSchema,title:string(250),durationMinutes:{type:'integer',minimum:1,maximum:600},examMode:{type:'string',enum:['standard','coding']},instructions:string(10000),questions:{type:'array',minItems:1,maxItems:50,items:schemaQuestion}},['classroom_id','title','durationMinutes','questions']), annotations:annotation('Create unpublished test draft',false), scope:'drafts:write', roles:teachers },
  { name:'create_assignment_draft', description:'Teacher only. Create a new unpublished text, file, or document assignment. Review and publish it on NeuroClass. Does not notify students or grade work.', inputSchema:obj({classroom_id:idSchema,title:string(250),description:string(5000),instructions:string(10000),assignmentType:{type:'string',enum:['text','file','document']},totalMarks:{type:'number',minimum:0,maximum:1000},dueAt:{type:'string',format:'date-time'}},['classroom_id','title']), annotations:annotation('Create unpublished assignment draft',false), scope:'drafts:write', roles:teachers },
];
export function directoryTools(scopes: readonly string[] = [], role: string | null = null) {
  return [...TOOLS.map(({scope,roles,...definition}) => ({
    ...definition,
    _meta:{securitySchemes:[{type:'oauth2',scopes:[scope]}]},
    securitySchemes:[{type:'oauth2',scopes:[scope]}],
  })),...managementDefinitions(scopes,role)];
}
function record(input:unknown):Json {
  return input !== null && typeof input === 'object' && !Array.isArray(input) ? input as Json : {};
}
function project(input:unknown,keys:readonly string[]):Json {
  const r=record(input); const result:Json={};
  for(const key of keys) {
    const value=r[key];
    if(typeof value==='string') result[key]=value.slice(0,500);
    else if(typeof value==='boolean' || value===null || (typeof value==='number' && Number.isFinite(value))) result[key]=value;
  }
  return result;
}
function rows(input:unknown,keys:readonly string[]) {
  return Array.isArray(input) ? input.slice(0,200).map(item=>project(item,keys)) : [];
}
const testKeys=['id','classroomId','title','subject','status','availability','durationMinutes','totalMarks','scheduledStart','scheduledEnd','examMode'];
const assignmentKeys=['id','classroomId','title','status','assignmentType','availableFrom','dueAt','totalMarks'];
export async function callDirectoryTool(grant:DirectoryGrant,name:string,raw:unknown):Promise<Json> {
  if(isManagementTool(name))return callManagementTool(grant.user,await roleOfUser(grant.user),grant.scopes,name,raw);
  const tool=TOOLS.find(x=>x.name===name);
  if(!tool) throw new ApiError(404,'Tool unavailable in directory connector.');
  if(!grant.scopes.includes(tool.scope)) throw forbidden('This connection has not granted the required scope.');
  const role=await roleOfUser(grant.user);
  if(!role || !tool.roles.includes(role)) throw forbidden('This tool is not available for your account role.');
  const user=grant.user;
  if(name==='list_classrooms') {
    parse(empty,raw??{});
    const r=record(await callTool(user,'list_my_classrooms',{}));
    return {classrooms:rows(r.classrooms,['id','name','subject'])};
  }
  if(name==='list_tests') {
    const args=parse(classInput,raw);
    const r=await callTool(user,role==='teacher'?'list_tests':'list_my_tests',args);
    return {tests:rows(role==='teacher'?r:record(r).tests,testKeys)};
  }
  if(name==='list_assignments') {
    const args=parse(classInput,raw);
    const r=record(await callTool(user,role==='teacher'?'list_assignments':'list_my_assignments',args));
    return {assignments:rows(r.assignments,assignmentKeys)};
  }
  if(name==='create_test_draft') {
    const args=parse(testInput,raw);
    const r=await callTool(user,'create_test',{...args,publish:false});
    return {draft:project(r,['id','title','status']),reviewUrl:'https://neuroclass.pages.dev/teacher',published:false};
  }
  if(name==='create_assignment_draft') {
    const args=parse(assignmentInput,raw);
    const r=await callTool(user,'create_assignment',{...args,publish:false});
    return {draft:project(r,['id','title','status']),reviewUrl:'https://neuroclass.pages.dev/teacher',published:false};
  }
  throw new ApiError(404,'Tool unavailable.');
}
