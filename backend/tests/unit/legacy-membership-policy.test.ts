import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import type { AuthedUser } from '../../modules/core/http';
import { __setDbForTests } from '../../modules/core/http';
import { exactEmailPattern, lookupEnrollment, verifiedLoginEmail } from '../../modules/core/membership';
import { confirmedEnrollmentEmail, findEnrollment } from '../../modules/core/access';

const { from, rpc, getUser, getUserById, sendAttendanceConfirmationEmail, generateLink } = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), getUser: vi.fn(), getUserById: vi.fn(), sendAttendanceConfirmationEmail: vi.fn(), generateLink: vi.fn(),
}));
vi.mock('../../database/supabase', () => ({
  supabase: { from, rpc, auth: { getUser, admin: { getUserById, generateLink } } },
  isSupabaseServiceRoleConfigured: () => true,
}));
vi.mock('../../lib/attendanceEmail', () => ({ sendAttendanceConfirmationEmail }));
import { supabase } from '../../database/supabase';
import { verifyAttendance, getActiveAttendanceSession } from '../../services/attendanceApi';
import { authorizeClassroomRead, listClassroomMaterials, downloadClassroomMaterial } from '../../services/materialApi';
import { POST as handoff } from '../../app/api/attendance/mobile-handoff/route';
import { assertStudentOwnsClassroom, assertStudentInAttendanceSession, assertTeacherOrStudentCanRegister } from '../../lib/aiGateway';

const CLASS = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const UID = '33333333-3333-4333-8333-333333333333';
const VICTIM = '44444444-4444-4444-8444-444444444444';
const OWNER = '55555555-5555-4555-8555-555555555555';
const SESSION = '66666666-6666-4666-8666-666666666666';
const MATERIAL = '77777777-7777-4777-8777-777777777777';
const VERIFY = '88888888-8888-4888-8888-888888888888';
const CONFIRMED = '2027-01-01T00:00:00.000Z';
const AUTH = 'Bearer synthetic-qa-token-00000000000';
type Row = Record<string, any>;
const hash = (v: string) => createHash('sha256').update(v).digest('hex');

let roster: Row[];
let actor: Row;
let policy: Row;
let sessionEnd: string;
let challengeEnd: string;
let calls: {table:string;column:string;value:unknown;method:string}[];
let inserts: {table:string;row:Row}[];

function rosterRow(email: string, linked: string | null = null, classroomId = CLASS) {
  return {id: 'roster-fixture', classroom_id: classroomId, user_id: linked, name: 'Fixture', email};
}
function user(email = 'a_b@example.invalid', confirmed = true) {
  return { id: UID, email, ...(confirmed ? {email_confirmed_at: CONFIRMED} : {}), created_at: CONFIRMED };
}
function coreUser(value: Row, synthetic = false): AuthedUser {
  return {id: value.id, email: value.email, user: value as any, ...(synthetic ? { authSource:'mcp' } as const : {})};
}

beforeEach(() => {
  roster = [];
  actor = user();
  policy = {pin:true, teacher_face:true, liveness:true};
  sessionEnd = new Date(Date.now()+60_000).toISOString();
  challengeEnd = sessionEnd;
  calls = [];
  inserts = [];
  vi.clearAllMocks();
  rpc.mockResolvedValue({data:true,error:null});
  getUser.mockImplementation(async () => ({data:{user:actor}, error:null}));
  getUserById.mockImplementation(async () => ({data:{user:actor}, error:null}));
  sendAttendanceConfirmationEmail.mockResolvedValue(undefined);
  generateLink.mockResolvedValue({ data: { user: {id: UID}, properties: { hashed_token: 'synthetic-fixture-only' } }, error: null });
  from.mockImplementation((table:string) => {
    let filters: {column:string;value:unknown;method:string}[] = [];
    let write: Row | undefined;
    let limit = Infinity;
    const state = {
      select() {return this;}, eq(column:string,value:unknown) {return this.filter('eq',column,value);},
      is(column:string,value:unknown) {return this.filter('is',column,value);},
      ilike(column:string,value:unknown) {return this.filter('ilike',column,value);},
      contains() {return this;}, gt() {return this;}, order() {return this;},
      limit(n:number) {limit=n;return this;},
      filter(method:string,column:string,value:unknown) {filters.push({method,column,value});calls.push({table,method,column,value});return this;},
      insert(row:Row) {write=row;inserts.push({table,row});return this;},
      then(resolve:any,reject:any) {return Promise.resolve({data:rows(),error:null}).then(resolve,reject);},
      async maybeSingle() {const data=rows();return {data:data[0]??null,error:null};},
      async single() {const data=rows();return {data:data[0]??null,error:null};},
    };
    function rows() {
      let source: Row[] = [];
      if (write) source = [{id:VERIFY,...write}];
      else if (table==='users') source=[{role:'student'}];
      else if (table==='classrooms') source=[{id:CLASS,user_id:OWNER,name:'Fixture class'}];
      else if (table==='students') source=roster;
      else if (table==='attendance_sessions') source=[{
        id:SESSION,classroom_id:CLASS,teacher_id:OWNER,status:'open',ends_at:sessionEnd,challenge_expires_at:challengeEnd,
        verification_policy:policy,pin_hash:hash('123456'),challenge_token_hash:hash('fixture-token'),
      }];
      else if (table==='classroom_materials') source=[{id:MATERIAL,classroom_id:CLASS,name:'Fixture material',mime_type:'text/plain',storage_path:'fixture/object',visibility:'classroom'}];
      // Deliberately treat ILIKE as overbroad to prove JS exact matching is a
      // second authorization barrier even if PostgREST expands a wildcard alias.
      return source.filter(row=>filters.every(f=>f.method==='ilike'||row[f.column]===f.value)).slice(0,limit);
    }
    return state;
  });
  __setDbForTests({from,auth:{getUser,getUserById,admin:{getUserById}}} as any);
});
afterEach(()=>__setDbForTests(null));

const verifyRequest = (data: Row) => new Request('https://fixture.invalid/attendance/verify', {
  method:'POST',headers:{Authorization:AUTH,'Content-Type':'application/json'}, body:JSON.stringify({sessionId:SESSION,idempotencyKey:'fixture-key',...data}),
});
const materialRequest = () => new Request('https://fixture.invalid/api/materials?classroomId='+CLASS,{headers:{Authorization:AUTH}});

describe('verified classroom enrollment', () => {
  it('escapes literal LIKE metacharacters and preserves confirmed identity only', () => {
    expect(exactEmailPattern('a_%*\\@example.invalid')).toBe('a\\_\\%\\*\\\\@example.invalid');
    expect(verifiedLoginEmail({email:'Test@EXAMPLE.INVALID',email_confirmed_at:CONFIRMED})).toBe('test@example.invalid');
    expect(verifiedLoginEmail({email:'test@example.invalid'})).toBeNull();
  });
  it.each(['a_b@example.invalid','a%b@example.invalid','a*b@example.invalid'])('rejects wildcard alias %s in every shared lookup', async email => {
    roster = [rosterRow('axb@example.invalid')];
    actor = user(email);
    expect(await findEnrollment(CLASS,coreUser(actor))).toBeNull();
    await expect(authorizeClassroomRead(CLASS,UID,verifiedLoginEmail(actor as any))).rejects.toMatchObject({status:403});
    expect((await listClassroomMaterials(materialRequest())).status).toBe(403);
    expect((await getActiveAttendanceSession(new Request('https://fixture.invalid?classroomId='+CLASS,{headers:{Authorization:AUTH}}))).status).toBe(403);
    expect((await verifyAttendance(verifyRequest({pin:'123456'}))).status).toBe(403);
    expect(inserts).toEqual([]);
  });
  it('rejects a verified matching email already linked to another account',async()=>{
    roster=[rosterRow(actor.email,VICTIM)];
    expect(await findEnrollment(CLASS,coreUser(actor))).toBeNull();
    await expect(authorizeClassroomRead(CLASS,UID,verifiedLoginEmail(actor as any))).rejects.toMatchObject({status:403});
    expect((await verifyAttendance(verifyRequest({pin:'123456'}))).status).toBe(403);
    expect(inserts).toEqual([]);
  });
  it('preserves verified case-insensitive historical enrollment without crossing classrooms',async()=>{
    roster=[rosterRow(actor.email.toUpperCase(),null,OTHER),rosterRow(actor.email.toUpperCase())];
    expect((await findEnrollment(CLASS,coreUser(actor)))?.classroom_id).toBe(CLASS);
    expect(await authorizeClassroomRead(CLASS,UID,verifiedLoginEmail(actor as any))).toBe('student');
    expect((await listClassroomMaterials(materialRequest())).status).toBe(200);
    expect(calls).toContainEqual({table:'students',method:'is',column:'user_id',value:null});
    expect(calls).toContainEqual({table:'students',method:'ilike',column:'email',value:'a\\_b@example.invalid'});
  });
  it('rejects an unconfirmed historical email but honors authoritative linked IDs',async()=>{
    actor=user('a_b@example.invalid',false);
    roster=[rosterRow(actor.email)];
    expect(await findEnrollment(CLASS,coreUser(actor))).toBeNull();
    expect((await listClassroomMaterials(materialRequest())).status).toBe(403);
    expect(calls.some(c=>c.method==='ilike')).toBe(false);
    roster=[rosterRow('different@example.invalid',UID)];
    expect((await findEnrollment(CLASS,coreUser(actor)))?.user_id).toBe(UID);
  });
  it('does not authorize duplicate exact unlinked roster rows',async()=>{
    roster=[rosterRow(actor.email),{...rosterRow(actor.email),id:'duplicate'}];
    const result=await lookupEnrollment(supabase,CLASS,UID,() => actor.email,'id,email,user_id');
    expect(result.data).toBeNull();
  });
  it('revalidates a synthetic MCP owner email via Auth, not stale metadata',async()=>{
    const stale=coreUser({id:UID,email:'old@example.invalid'},true);
    expect(await confirmedEnrollmentEmail(stale)).toBe(actor.email);
    expect(await confirmedEnrollmentEmail(stale)).toBe(actor.email);
    expect(getUserById).toHaveBeenCalledTimes(1);
    roster=[rosterRow('old@example.invalid')];
    expect(await findEnrollment(CLASS,stale)).toBeNull();
    actor=user(actor.email,false);
    expect(await confirmedEnrollmentEmail(coreUser({id:UID,email:actor.email},true))).toBeNull();
  });
  it('gateway biometric registration/liveness actions reject another linked user and unconfirmed legacy address',async()=>{
    const checks = [
      (auth:any)=>assertStudentOwnsClassroom(auth,'roster-fixture',CLASS),
      (auth:any)=>assertStudentInAttendanceSession(auth,'roster-fixture',CLASS,SESSION),
      (auth:any)=>assertTeacherOrStudentCanRegister(auth,'roster-fixture',CLASS),
    ];
    roster=[rosterRow(actor.email,VICTIM)];
    const auth=()=>({db:supabase,user:actor as any});
    for (const check of checks) await expect(check(auth())).rejects.toMatchObject({status:403});
    roster=[rosterRow(actor.email)];
    actor=user(actor.email,false);
    for (const check of checks) await expect(check(auth())).rejects.toMatchObject({status:403});
    actor=user(actor.email,true);
    for (const check of checks) await expect(check(auth())).resolves.toBeUndefined();
    roster=[rosterRow(actor.email,VICTIM)];
    await expect(assertTeacherOrStudentCanRegister({db:supabase,user:{...actor,id:OWNER} as any},'roster-fixture',CLASS)).resolves.toBeUndefined();
  });
  it('does not return a generated handoff token for a different Auth account',async()=>{
    roster=[rosterRow(actor.email,UID)];
    const request=()=>new Request('https://fixture.invalid',{method:'POST',headers:{Authorization:AUTH,'Content-Type':'application/json'},body:JSON.stringify({classroomId:CLASS,returnTo:'neuroclass://attendance-return'})}) as any;
    generateLink.mockResolvedValueOnce({data:{user:{id:VICTIM},properties:{hashed_token:'other-fixture'}},error:null});
    const denied=await handoff(request());
    expect(denied.status).toBe(503);
    expect(await denied.text()).not.toContain('other-fixture');
    const accepted=await handoff(request());
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get('Cache-Control')).toBe('private, no-store');
  });
  it('mobile handoff refuses wrong linked identity and unconfirmed email before generating a magic link',async()=>{
    const body=JSON.stringify({classroomId:CLASS,returnTo:'neuroclass://attendance-return'});
    const request=()=>new Request('https://fixture.invalid',{method:'POST',headers:{Authorization:AUTH,'Content-Type':'application/json'},body}) as any;
    roster=[rosterRow(actor.email,VICTIM)];
    expect((await handoff(request())).status).toBe(403);
    actor=user(actor.email,false);
    roster=[rosterRow(actor.email,UID)];
    expect((await handoff(request())).status).toBe(403);
    expect(generateLink).not.toHaveBeenCalled();
  });
});

describe('stored attendance policy',()=>{
  beforeEach(()=>{roster=[rosterRow(actor.email,UID)];});
  it.each([{pin:true,multi_level:true,geofence:true},{pin:true,student_face:true},{pin:true,face_match:true},{pin:true,geofence:true},{}])('rejects legacy PIN/token shortcuts for policy %j',async p=>{
    policy=p;
    expect((await verifyAttendance(verifyRequest({pin:'123456',challengeToken:'fixture-token',faceDetected:true,faceMatchScore:100,livenessScore:100}))).status).toBe(403);
    expect(inserts).toEqual([]);
    expect(sendAttendanceConfirmationEmail).not.toHaveBeenCalled();
  });
  it.each([{pin:'123456'},{challengeToken:'fixture-token'}])('permits valid legacy proof and ignores supplied biometric scores',async proof=>{
    const response=await verifyAttendance(verifyRequest({...proof,faceDetected:true,faceMatchScore:100,livenessScore:100}));
    expect(response.status).toBe(200);
    const body=await response.json();
    expect(body.stats).toMatchObject({score:0,liveness:0,confidence:100});
    expect(inserts.filter(i=>i.table==='attendance')).toHaveLength(1);
    expect(inserts.find(i=>i.table==='attendance')?.row).toMatchObject({status:'Present',student_id:'roster-fixture'});
  });
  it('denies a valid challenge when the shared attempt quota is exhausted',async()=>{
    rpc.mockResolvedValueOnce({data:false,error:null});
    const response=await verifyAttendance(verifyRequest({pin:'123456'}));
    expect(response.status).toBe(429);
    expect(rpc).toHaveBeenCalledWith('nc_rate_limit_hit',{p_bucket:'attendance_challenge',p_subject:UID+':'+SESSION,p_window_seconds:900,p_max:8});
    expect(inserts).toEqual([]);
    expect(sendAttendanceConfirmationEmail).not.toHaveBeenCalled();
  });
  it('fails closed on shared quota service errors without writing attendance',async()=>{
    rpc.mockResolvedValueOnce({data:null,error:{code:'synthetic'}});
    expect((await verifyAttendance(verifyRequest({pin:'123456'}))).status).toBe(503);
    expect(inserts).toEqual([]);
  });
  it('fails closed when the challenge expiry is past even if session is otherwise open',async()=>{
    challengeEnd=new Date(Date.now()-1_000).toISOString();
    expect((await verifyAttendance(verifyRequest({pin:'123456'}))).status).toBe(403);
    expect(inserts.filter(i=>i.table==='attendance')).toHaveLength(0);
  });
});
