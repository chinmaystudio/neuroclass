import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
const { issueDirectoryCode,resolveDirectoryGrant,exchangeDirectoryCode,refreshDirectoryAccess,revokeDirectoryGrant,authenticate,roleOfUser,callDirectoryTool }=vi.hoisted(()=>({
 issueDirectoryCode:vi.fn(),resolveDirectoryGrant:vi.fn(),exchangeDirectoryCode:vi.fn(),refreshDirectoryAccess:vi.fn(),revokeDirectoryGrant:vi.fn(),
 authenticate:vi.fn(),roleOfUser:vi.fn(),callDirectoryTool:vi.fn(),
}));
vi.mock('../../modules/mcp/directory-oauth-service',()=>({CLAUDE_CLIENT:{id:'neuroclass-claude',label:'Claude',redirectUri:'https://claude.ai/api/mcp/auth_callback',scopes:['classrooms:read','assessments:read','drafts:write','teacher:manage','teacher:records']},CHATGPT_CLIENT:{id:'neuroclass-chatgpt',label:'ChatGPT',redirectUri:'https://chatgpt.com/connector_platform_oauth_redirect',scopes:['classrooms:read','assessments:read','drafts:write','teacher:manage','teacher:records']},issueDirectoryCode,resolveDirectoryGrant,exchangeDirectoryCode,refreshDirectoryAccess,revokeDirectoryGrant}));
vi.mock('../../modules/core/http',async (original)=>({...await original<typeof import('../../modules/core/http')>(),authenticate}));
vi.mock('../../modules/mcp/tools',()=>({roleOfUser,callTool:vi.fn()}));
vi.mock('../../modules/mcp/public-tools',()=>({DIRECTORY_SCOPES:['classrooms:read','assessments:read','drafts:write','teacher:manage','teacher:records'],directoryTools:()=>[{name:'list_classrooms',securitySchemes:[{scopes:['classrooms:read']}]},{name:'create_test_draft',securitySchemes:[{scopes:['drafts:write']}]}],callDirectoryTool}));
import {authorizationMetadata,resourceMetadata,connectionManifest,beginAuthorization,consent,exchangeToken,directoryMcp} from '../../modules/mcp/directory-http';
import {oauthChallenge} from '../../modules/mcp/directory-oauth-policy';
const issuer='https://api.fixture.invalid',frontend='https://app.fixture.invalid',resource=issuer+'/api/mcp/directory';
const query={client_id:'neuroclass-claude',redirect_uri:'https://claude.ai/api/mcp/auth_callback',resource,response_type:'code',state:'abc1234567890000',code_challenge:oauthChallenge('a'.repeat(43)),code_challenge_method:'S256',scope:'classrooms:read'};
const grant={user:{id:'fixture'},scopes:['classrooms:read']};
beforeEach(()=>{
 vi.stubEnv('NEUROCLASS_DIRECTORY_OAUTH_ENABLED','true');vi.stubEnv('NEUROCLASS_DIRECTORY_ISSUER',issuer);vi.stubEnv('NEUROCLASS_DIRECTORY_FRONTEND',frontend);vi.clearAllMocks();
 authenticate.mockResolvedValue(grant.user);resolveDirectoryGrant.mockResolvedValue(grant);roleOfUser.mockResolvedValue('teacher');
 issueDirectoryCode.mockResolvedValue(query.redirect_uri+'?code=test&state='+query.state);
 exchangeDirectoryCode.mockResolvedValue({access_token:'fixture',token_type:'Bearer'});
 callDirectoryTool.mockResolvedValue({classrooms:[]});
});
afterEach(()=>vi.unstubAllEnvs());
describe('disabled by default and Claude OAuth HTTP endpoints',()=>{
 it('does not expose metadata or any credential route until enabled',async()=>{
   vi.stubEnv('NEUROCLASS_DIRECTORY_OAUTH_ENABLED','false');
   expect(authorizationMetadata().status).toBe(404);
   expect(resourceMetadata().status).toBe(404);
   expect(connectionManifest().status).toBe(404);
   expect((await directoryMcp(new Request(resource))).status).toBe(404);
 });
 it('advertises exact resource, issuer, PKCE, and public-client token flow',async()=>{
   expect(await authorizationMetadata().json()).toMatchObject({issuer,token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256']});
   expect(await resourceMetadata().json()).toMatchObject({resource,authorization_servers:[issuer]});
 });
 it('publishes a credential-free setup manifest for enabled clients only',async()=>{
   vi.stubEnv('NEUROCLASS_DIRECTORY_DRAFTS_ENABLED','false');vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','false');
   const first=await connectionManifest().json();expect(first).toMatchObject({url:resource,drafts_enabled:false,oauth:{user_consent_required:true,pkce_method:'S256'}});expect(first.oauth.registered_clients.map((x:any)=>x.client_id)).toEqual(['neuroclass-claude']);
   vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','true');const second=await connectionManifest().json();expect(second.oauth.registered_clients.map((x:any)=>x.client_id)).toEqual(['neuroclass-claude','neuroclass-chatgpt']);expect(second.setup_prompt).toContain('Never ask');expect(JSON.stringify(second)).not.toContain('nc_live_');expect(second.oauth.registered_clients.every((x:any)=>!x.scopes.includes('drafts:write'))).toBe(true);
 });
 it('advertises expanded teacher scopes only when separately enabled',async()=>{
 vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED','false');
 expect((await authorizationMetadata().json()).scopes_supported).not.toContain('teacher:manage');
 vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED','true');
 expect((await authorizationMetadata().json()).scopes_supported).toContain('teacher:records');
 expect((await connectionManifest().json()).teacher_management_enabled).toBe(true);
 });
 it('redirects to the trusted authorization consent page; rejects arbitrary redirect and duplicate parameters',()=>{
   const url=issuer+'/api/mcp/oauth/authorize?'+new URLSearchParams(query);
   const res=beginAuthorization(new Request(url));
   expect(res.status).toBe(303);expect(new URL(res.headers.get('location')!).origin).toBe(frontend);
   expect(beginAuthorization(new Request(url+'&state=replace')).status).toBe(400);
   expect(beginAuthorization(new Request(issuer+'/api/mcp/oauth/authorize?'+new URLSearchParams({...query,redirect_uri:'https://evil.invalid/'}))).status).toBe(400);
 });
 it('supports only the exact ChatGPT callback and required resource after its separate flag is enabled',()=>{
   const chat={...query,client_id:'neuroclass-chatgpt',redirect_uri:'https://chatgpt.com/connector_platform_oauth_redirect'};
   const mk=(x:any)=>new Request(issuer+'/api/mcp/oauth/authorize?'+new URLSearchParams(x));
   expect(beginAuthorization(mk(chat)).status).toBe(400);
   vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','true');
   expect(beginAuthorization(mk(chat)).status).toBe(303);
   expect(beginAuthorization(mk({...chat,redirect_uri:chat.redirect_uri+'/evil'})).status).toBe(400);
   vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','false');
 });
 it('rejects cross-origin consent and never grants on decline',async()=>{
   const mk=(origin:string,approved:boolean)=>new Request(issuer+'/api/mcp/oauth/consent',{method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer fixture'},body:JSON.stringify({approved,query})});
   expect((await consent(mk('https://evil.invalid',true))).status).toBe(403);
   const declined=await consent(mk(frontend,false));
   expect(await declined.json()).toMatchObject({redirect:query.redirect_uri+'?error=access_denied&state='+query.state+'&iss='+encodeURIComponent(issuer)});
   expect(issueDirectoryCode).not.toHaveBeenCalled();
   const accepted=await consent(mk(frontend,true));expect(accepted.status).toBe(200);expect(issueDirectoryCode).toHaveBeenCalledTimes(1);
 });
 it('accepts a narrower approved scope set but rejects extra or duplicate scopes',async()=>{
 const q={...query,scope:'classrooms:read assessments:read teacher:manage teacher:records'};vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED','true');const mk=(approvedScopes:string[])=>new Request(issuer+'/api/mcp/oauth/consent',{method:'POST',headers:{origin:frontend,'content-type':'application/json',authorization:'Bearer fixture'},body:JSON.stringify({approved:true,query:q,approvedScopes})});
 expect((await consent(mk(['classrooms:read']))).status).toBe(200);expect(issueDirectoryCode).toHaveBeenCalledWith(grant.user,expect.objectContaining({scope:'classrooms:read'}),resource,expect.any(Array),issuer);
 issueDirectoryCode.mockClear();expect((await consent(mk(['drafts:write']))).status).toBe(400);expect((await consent(mk(['classrooms:read','classrooms:read']))).status).toBe(400);expect(issueDirectoryCode).not.toHaveBeenCalled();
 });
 it('rejects client secrets, duplicate request keys and unsupported grants',async()=>{
   const form='grant_type=authorization_code&client_id=neuroclass-claude&redirect_uri='+encodeURIComponent(query.redirect_uri)+'&code=fixture&code_verifier='+('a'.repeat(43));
   const mk=(body:string)=>new Request(issuer+'/api/mcp/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body});
   expect((await exchangeToken(mk(form+'&client_secret=secret'))).status).toBe(400);
   expect((await exchangeToken(mk(form+'&client_id=evil'))).status).toBe(400);
   expect((await exchangeToken(mk('grant_type=client_credentials'))).status).toBe(400);
   expect((await exchangeToken(mk(form))).status).toBe(200);
 });
 it('challenges unauthenticated clients and filters tool discovery by granted scopes',async()=>{
   const unauth=await directoryMcp(new Request(resource,{method:'POST',body:'{}'}));
   expect(unauth.status).toBe(401);expect(unauth.headers.get('www-authenticate')).toContain('resource_metadata');
   const mk=(method:string,params?:object)=>new Request(resource,{method:'POST',headers:{authorization:'Bearer fixture','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
   const listed=await directoryMcp(mk('tools/list'));expect(await listed.json()).toMatchObject({result:{tools:[{name:'list_classrooms'}]}});
   const result=await directoryMcp(mk('tools/call',{name:'list_classrooms',arguments:{}}));expect(await result.json()).toMatchObject({result:{isError:false}});
 });
});
