import { describe,it,expect,vi,beforeEach,afterEach } from 'vitest';
import { __setDbForTests } from '../../modules/core/http';
const { roleOfUser }=vi.hoisted(()=>({roleOfUser:vi.fn(async ()=>'teacher' as 'teacher'|'student'|null)}));
vi.mock('../../modules/mcp/tools',()=>({roleOfUser,callTool:vi.fn()}));
import { CLAUDE_CLIENT, issueDirectoryCode, exchangeDirectoryCode,refreshDirectoryAccess,resolveDirectoryGrant,revokeDirectoryGrant } from '../../modules/mcp/directory-oauth-service';
import { oauthChallenge,createDirectorySecret,hashDirectorySecret } from '../../modules/mcp/directory-oauth-policy';
const resource='https://fixture.invalid/api/mcp/directory',verifier='a'.repeat(43),uid='00000000-0000-4000-8000-000000000081';
const user={id:uid,email:'teacher@example.invalid',user:{id:uid}} as any;
const query={client_id:CLAUDE_CLIENT.id,redirect_uri:CLAUDE_CLIENT.redirectUri,resource,response_type:'code',state:'abc1234567890000',code_challenge:oauthChallenge(verifier),code_challenge_method:'S256',scope:'classrooms:read drafts:write'};
let grant:any,profile:any,rpc:ReturnType<typeof vi.fn>,from:ReturnType<typeof vi.fn>,insert:ReturnType<typeof vi.fn>,update:ReturnType<typeof vi.fn>,filters:any[];
beforeEach(()=>{
  roleOfUser.mockResolvedValue('teacher');
  grant={client_id:CLAUDE_CLIENT.id,user_id:uid,scopes:['classrooms:read','drafts:write'],revoked_at:null,expires_at:new Date(Date.now()+100000).toISOString(),access_expires_at:new Date(Date.now()+100000).toISOString(),resource,code_consumed_at:new Date().toISOString()};
  profile={uid,email:user.email,role:'teacher'}; filters=[];
  insert=vi.fn(async()=>({error:null}));
  update=vi.fn(()=>chain('nc_mcp_oauth_grants'));
  function chain(table:string):any {return {select:()=>chain(table),eq:(k:string,v:unknown)=>{filters.push([k,v]);return chain(table)},is:(k:string,v:unknown)=>{filters.push([k,v]);return Promise.resolve({error:null})},insert,update,maybeSingle:async()=>({data:table==='users'?profile:grant,error:null})}}
  from=vi.fn(chain);
  rpc=vi.fn(async()=>({data:['classrooms:read','drafts:write'],error:null}));
  __setDbForTests({from,rpc} as any);
});
afterEach(()=>__setDbForTests(null));
describe('Claude scoped OAuth grant service (isolated fake database)',()=>{
 it('uses official exact callback; stores only code hash and approved scopes',async()=>{
   const redirect=new URL(await issueDirectoryCode(user,query,resource));
   expect(redirect.origin+redirect.pathname).toBe(CLAUDE_CLIENT.redirectUri);
   expect(redirect.searchParams.get('state')).toBe(query.state);
   const code=redirect.searchParams.get('code')!;
   expect(insert).toHaveBeenCalledWith(expect.objectContaining({code_hash:hashDirectorySecret(code,'nc_code_'),code_challenge:query.code_challenge,resource,scopes:['classrooms:read','drafts:write']}));
   expect(JSON.stringify(insert.mock.calls)).not.toContain(code);
 });
 it('rejects a student trying to consent to teacher writes and an attacker callback',async()=>{
   roleOfUser.mockResolvedValue('student');
   await expect(issueDirectoryCode(user,query,resource)).rejects.toMatchObject({status:403});
   await expect(issueDirectoryCode(user,{...query,redirect_uri:'https://attacker.invalid'},resource)).rejects.toThrow();
   expect(insert).not.toHaveBeenCalled();
 });
 it('rejects student management/records consent and strips teacher scopes on role downgrade',async()=>{
 roleOfUser.mockResolvedValue('student');
 await expect(issueDirectoryCode(user,{...query,scope:'classrooms:read teacher:manage teacher:records'},resource)).rejects.toMatchObject({status:403});
 grant.scopes=['classrooms:read','teacher:manage','teacher:records'];profile.role='student';
 expect(await resolveDirectoryGrant(createDirectorySecret('nc_access_'),resource)).toMatchObject({scopes:['classrooms:read']});
 });
 it('exchanges only the bound code via the atomic RPC; no raw secrets in DB arguments',async()=>{
   const code=createDirectorySecret('nc_code_');
   const res=await exchangeDirectoryCode({client_id:query.client_id,redirect_uri:query.redirect_uri,resource,code,code_verifier:verifier},resource);
   expect(rpc).toHaveBeenCalledWith('nc_mcp_oauth_exchange',expect.objectContaining({p_code_hash:hashDirectorySecret(code,'nc_code_'),p_challenge:query.code_challenge,p_access_hash:hashDirectorySecret(res.access_token,'nc_access_'),p_refresh_hash:hashDirectorySecret(res.refresh_token,'nc_refresh_')}));
   expect(JSON.stringify(rpc.mock.calls)).not.toContain(code);expect(JSON.stringify(rpc.mock.calls)).not.toContain(res.access_token);
   expect(res.token_type).toBe('Bearer');
 });
 it('rejects stale/claimed code based on atomic RPC and mismatched resource without issuing a token',async()=>{
   const input={client_id:query.client_id,redirect_uri:query.redirect_uri,resource,code:createDirectorySecret('nc_code_'),code_verifier:verifier};
   rpc.mockResolvedValue({data:null,error:null} as any);
   await expect(exchangeDirectoryCode(input,resource)).rejects.toMatchObject({code:'invalid_grant'});
   rpc.mockClear();
   await expect(exchangeDirectoryCode({...input,resource:'https://other.invalid/'},resource)).rejects.toMatchObject({code:'invalid_grant'});
   expect(rpc).not.toHaveBeenCalled();
 });
 it('rotates refresh and access tokens only through the atomic refresh RPC',async()=>{
   const old=createDirectorySecret('nc_refresh_');
   const res=await refreshDirectoryAccess({client_id:query.client_id,resource,refresh_token:old},resource);
   expect(res.refresh_token).not.toBe(old);
   expect(rpc).toHaveBeenCalledWith('nc_mcp_oauth_refresh',expect.objectContaining({p_refresh_hash:hashDirectorySecret(old,'nc_refresh_'),p_next_refresh_hash:hashDirectorySecret(res.refresh_token,'nc_refresh_')}));
 });
 it('checks expiry, revocation, audience and role on each tool request; rejects broad legacy tokens',async()=>{
   const access=createDirectorySecret('nc_access_');
   expect(await resolveDirectoryGrant(access,resource)).toMatchObject({scopes:['classrooms:read','drafts:write']});
   profile.role='student';expect(await resolveDirectoryGrant(access,resource)).toMatchObject({scopes:['classrooms:read']});
   grant.revoked_at=new Date().toISOString();expect(await resolveDirectoryGrant(access,resource)).toBeNull();
   grant.revoked_at=null;grant.access_expires_at='invalid';expect(await resolveDirectoryGrant(access,resource)).toBeNull();
   expect(await resolveDirectoryGrant('nc_live_'+'A'.repeat(32),resource)).toBeNull();
 });
 it('owner disconnect is constrained to the signed-in account',async()=>{
   await revokeDirectoryGrant(user,'00000000-0000-4000-8000-000000000082');
   expect(filters).toContainEqual(['user_id',uid]);expect(filters).toContainEqual(['revoked_at',null]);
 });
});
