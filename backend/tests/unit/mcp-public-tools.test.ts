import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { AuthedUser } from '../../modules/core/http';
const { callTool, roleOfUser } = vi.hoisted(()=>({callTool:vi.fn(),roleOfUser:vi.fn()}));
vi.mock('../../modules/mcp/tools',()=>({callTool,roleOfUser}));
import { callDirectoryTool, DIRECTORY_SCOPES, directoryTools } from '../../modules/mcp/public-tools';
const classId='00000000-0000-4000-8000-000000000001';
const user={id:'fixture-user'} as AuthedUser;
const grant={user,scopes:DIRECTORY_SCOPES};
const question={type:'mcq',prompt:'2+2?',options:[{text:'4',isCorrect:true},{text:'5',isCorrect:false}]};
const draft={classroom_id:classId,title:'Fixture quiz',durationMinutes:5,questions:[question]};
beforeEach(()=>{vi.clearAllMocks();roleOfUser.mockResolvedValue('teacher');callTool.mockResolvedValue({id:'draft',title:'Fixture quiz',status:'draft'});});
describe('directory tool scopes and disclosure',()=>{
 it('publishes only the five scoped, annotated tool definitions',()=>{
  expect(directoryTools().map(t=>t.name)).toEqual(['list_classrooms','list_tests','list_assignments','create_test_draft','create_assignment_draft']);
  for(const t of directoryTools()){expect(t.annotations.openWorldHint).toBe(false);expect(t.securitySchemes[0].type).toBe('oauth2');}
 });
 it('fails closed when scope missing',async()=>{
  await expect(callDirectoryTool({user,scopes:[]},'list_classrooms',{})).rejects.toMatchObject({status:403});
  expect(callTool).not.toHaveBeenCalled();
 });
 it('does not offer high-impact operations',async()=>{
  for(const t of ['grade_attempt','publish_test','get_classroom','get_test_results','release_test_results','grade_submission']) await expect(callDirectoryTool({user,scopes:['classrooms:read','assessments:read']},t,{})).rejects.toMatchObject({status:403});
  await expect(callDirectoryTool(grant,'join_classroom',{})).rejects.toMatchObject({status:404});
  expect(callTool).not.toHaveBeenCalled();
 });
 it('denies teacher action to student',async()=>{
  roleOfUser.mockResolvedValue('student');
  await expect(callDirectoryTool(grant,'create_test_draft',draft)).rejects.toMatchObject({status:403});
  expect(callTool).not.toHaveBeenCalled();
 });
 it('rejects extra publish and security parameters',async()=>{
  for(const extra of [{publish:true},{security:{requireCamera:true}}]) await expect(callDirectoryTool(grant,'create_test_draft',{...draft,...extra})).rejects.toMatchObject({status:400});
  expect(callTool).not.toHaveBeenCalled();
 });
 it('rejects invalid questions before any write',async()=>{
  await expect(callDirectoryTool(grant,'create_test_draft',{...draft,questions:[{...question,options:[]}]})).rejects.toMatchObject({status:400});
  expect(callTool).not.toHaveBeenCalled();
 });
 it('never passes publish=true and returns only draft metadata',async()=>{
  callTool.mockResolvedValue({id:'draft',title:'Fixture quiz',status:'draft',questions:[{answer:'private'}],email:'private'});
  const result=await callDirectoryTool(grant,'create_test_draft',draft);
  expect(callTool).toHaveBeenCalledWith(user,'create_test',expect.objectContaining({publish:false}));
  expect(result).toMatchObject({published:false,draft:{id:'draft',title:'Fixture quiz',status:'draft'}});
  expect(JSON.stringify(result)).not.toContain('private');
 });
 it('returns no classroom code, roster or user identifiers',async()=>{
  callTool.mockResolvedValue({classrooms:[{id:classId,name:'Fixture',subject:'SQL',code:'secret',students:[{email:'private'}]}]});
  expect(await callDirectoryTool(grant,'list_classrooms',{})).toEqual({classrooms:[{id:classId,name:'Fixture',subject:'SQL'}]});
 });
 it('switches student test listing to student service and strips grades',async()=>{
  roleOfUser.mockResolvedValue('student');callTool.mockResolvedValue({tests:[{id:'test',title:'SQL',availability:'scheduled',result:{score:99},openAttemptId:'private'}]});
  expect(await callDirectoryTool(grant,'list_tests',{classroom_id:classId})).toEqual({tests:[{id:'test',title:'SQL',availability:'scheduled'}]});
  expect(callTool).toHaveBeenCalledWith(user,'list_my_tests',{classroom_id:classId});
 });
 it('strips submissions and codes from assignment results',async()=>{
  callTool.mockResolvedValue({assignments:[{id:'a',title:'SQL',dueAt:'2027-01-02T00:00:00Z',mySubmission:{finalScore:50},stats:{studentEmail:'private'}}]});
  expect(await callDirectoryTool(grant,'list_assignments',{classroom_id:classId})).toEqual({assignments:[{id:'a',title:'SQL',dueAt:'2027-01-02T00:00:00Z'}]});
 });
 it('creates assignment only as a draft',async()=>{
  await callDirectoryTool(grant,'create_assignment_draft',{classroom_id:classId,title:'SQL assignment'});
  expect(callTool).toHaveBeenCalledWith(user,'create_assignment',expect.objectContaining({publish:false}));
 });
});
