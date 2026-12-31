import { beforeEach,describe,expect,it,vi } from 'vitest';
const {teacher,assignments,callTool,roleOfUser,rpc,audit}=vi.hoisted(()=>({
 teacher:{createTest:vi.fn(),getTeacherTest:vi.fn(),updateTest:vi.fn(),publishTest:vi.fn(),setTestStatus:vi.fn(),testResults:vi.fn(),attemptReview:vi.fn(),gradeAttempt:vi.fn(),releaseResults:vi.fn()},
 assignments:{createAssignment:vi.fn(),getAssignment:vi.fn(),updateAssignment:vi.fn(),setAssignmentStatus:vi.fn(),listSubmissions:vi.fn(),getSubmission:vi.fn(),gradeSubmission:vi.fn()},
 callTool:vi.fn(),roleOfUser:vi.fn(),rpc:vi.fn(),audit:vi.fn(),
}));
vi.mock('../../modules/assessments/teacher',()=>teacher);
vi.mock('../../modules/assignments/service',()=>assignments);
vi.mock('../../modules/mcp/tools',()=>({callTool,roleOfUser}));
vi.mock('../../modules/core/access',()=>({audit}));
vi.mock('../../modules/core/http',async original=>({...await original<typeof import('../../modules/core/http')>(),db:()=>({rpc})}));
import {callDirectoryTool,directoryTools} from '../../modules/mcp/public-tools';
const user={id:'teacher-fixture'} as any;
const id='00000000-0000-4000-8000-000000000001';
const scopes=['classrooms:read','assessments:read','teacher:manage','teacher:records'] as const;
const grant={user,scopes};
beforeEach(()=>{vi.clearAllMocks();roleOfUser.mockResolvedValue('teacher');rpc.mockResolvedValue({data:2,error:null});teacher.createTest.mockResolvedValue({id,title:'QA coding quiz',status:'draft'});teacher.publishTest.mockResolvedValue({id,status:'published'});assignments.gradeSubmission.mockResolvedValue({submission:{id,score:9}})});
describe('explicit teacher management scopes',()=>{
 it('never upgrades existing read-only grants; separates student-record access from management',()=>{
  expect(directoryTools(['classrooms:read'],'teacher').map(t=>t.name)).not.toContain('publish_test');
  expect(directoryTools(['teacher:manage'],'teacher').map(t=>t.name)).toContain('publish_test');
  expect(directoryTools(['teacher:manage'],'teacher').map(t=>t.name)).not.toContain('grade_submission');
  expect(directoryTools(scopes,'student').map(t=>t.name)).not.toContain('create_test');
 });
 it('blocks student and existing read-only teacher calls before any service mutation',async()=>{
  await expect(callDirectoryTool({user,scopes:['classrooms:read']},'publish_test',{test_id:id,confirmed:true})).rejects.toMatchObject({status:403});
  roleOfUser.mockResolvedValue('student');
  await expect(callDirectoryTool(grant,'publish_test',{test_id:id,confirmed:true})).rejects.toMatchObject({status:403});
  expect(teacher.publishTest).not.toHaveBeenCalled();
 });
 it('requires explicit confirmation on publish and rejects extra fields',async()=>{
  await expect(callDirectoryTool(grant,'publish_test',{test_id:id})).rejects.toMatchObject({status:400});
  await expect(callDirectoryTool(grant,'publish_test',{test_id:id,confirmed:true,student_id:id})).rejects.toMatchObject({status:400});
  expect(teacher.publishTest).not.toHaveBeenCalled();
  await callDirectoryTool(grant,'publish_test',{test_id:id,confirmed:true});
  expect(teacher.publishTest).toHaveBeenCalledWith(id,user,expect.any(Object));
 });
 it('creates a new validated coding draft through atomic questions RPC, without publishing',async()=>{
  const result=await callDirectoryTool(grant,'create_test',{classroom_id:id,title:'QA coding quiz',durationMinutes:5,examMode:'coding',questions:[{type:'coding',prompt:'Double the input',marks:2,coding:{languages:['python']},testCases:[{input:'2',expectedOutput:'4'}]}]});
  expect(result).toMatchObject({draft:{id,published:false,totalMarks:2}});
  expect(rpc).toHaveBeenCalledWith('nc_mcp_replace_draft_questions',expect.objectContaining({p_actor:user.id,p_test_id:id,p_questions:expect.any(Array)}));expect(teacher.publishTest).not.toHaveBeenCalled();
 });
 it('returns a known draft ID when question saving fails and avoids blind retries',async()=>{
  rpc.mockResolvedValue({error:{code:'23514'}});
  const result=await callDirectoryTool(grant,'create_test',{classroom_id:id,title:'QA coding quiz',durationMinutes:5,questions:[{type:'numerical',prompt:'1+1',numericAnswer:2}]});
  expect(result).toMatchObject({draft:{id},published:false,questionsSaved:false});
  expect(teacher.createTest).toHaveBeenCalledTimes(1);
 });
 it('requires confirmation for atomic replacement and refuses existing question IDs',async()=>{
  await expect(callDirectoryTool(grant,'replace_test_questions',{test_id:id,questions:[{type:'numerical',prompt:'1+1',numericAnswer:2}]})).rejects.toMatchObject({status:400});
  await expect(callDirectoryTool(grant,'replace_test_questions',{test_id:id,confirmed:true,questions:[{id,type:'numerical',prompt:'1+1',numericAnswer:2}]})).rejects.toMatchObject({status:400});
  expect(rpc).not.toHaveBeenCalled();
 });
 it('strips email and biometric registration details from rosters',async()=>{
  callTool.mockResolvedValue({students:[{id,name:'QA fixture',email:'hidden@example.invalid',face_registration_status:'registered',roll_number:'1'}]});
  expect(await callDirectoryTool(grant,'list_classroom_students',{classroom_id:id})).toEqual({students:[{id,name:'QA fixture',roll_number:'1'}]});
 });
 it('only exposes completed attempts',async()=>{
  teacher.attemptReview.mockResolvedValue({attempt:{status:'in_progress'},questions:[{answer:{response:'private'}}]});
  await expect(callDirectoryTool(grant,'review_attempt',{attempt_id:id})).rejects.toMatchObject({status:403});
 });
 it('grades assignment using score rather than broken legacy marks field; requires confirmation',async()=>{
  await expect(callDirectoryTool(grant,'grade_submission',{submission_id:id,score:9,returnToStudent:false})).rejects.toMatchObject({status:400});
  await callDirectoryTool(grant,'grade_submission',{submission_id:id,score:9,returnToStudent:false,confirmed:true});
  expect(assignments.gradeSubmission).toHaveBeenCalledWith(id,user,{score:9,feedback:undefined,returnToStudent:false});
 });
 it('does not access unfinished assignment drafts',async()=>{
  assignments.getSubmission.mockResolvedValue({submission:{status:'draft',textResponse:'private'}});
  await expect(callDirectoryTool(grant,'get_assignment_submission',{submission_id:id})).rejects.toMatchObject({status:403});
 });
});
