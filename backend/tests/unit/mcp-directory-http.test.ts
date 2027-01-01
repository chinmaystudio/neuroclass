import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
const { issueDirectoryCode,resolveDirectoryGrant,exchangeDirectoryCode,refreshDirectoryAccess,revokeDirectoryGrant,authenticate,roleOfUser,callDirectoryTool }=vi.hoisted(()=>({
 issueDirectoryCode:vi.fn(),resolveDirectoryGrant:vi.fn(),exchangeDirectoryCode:vi.fn(),refreshDirectoryAccess:vi.fn(),revokeDirectoryGrant:vi.fn(),
 authenticate:vi.fn(),roleOfUser:vi.fn(),callDirectoryTool:vi.fn(),
}));
vi.mock('../../modules/mcp/directory-oauth-service',()=>({CLAUDE_CLIENT:{id:'neuroclass-claude',label:'Claude',redirectUri:'https://claude.ai/api/mcp/auth_callback',scopes:['classrooms:read','assessments:read','drafts:write','teacher:manage','teacher:records']},CHATGPT_CLIENT:{id:'neuroclass-chatgpt',label:'ChatGPT',redirectUri:'https://chatgpt.com/connector_platform_oauth_redirect',scopes:['classrooms:read','assessments:read','drafts:write','teacher:manage','teacher:records']},issueDirectoryCode,resolveDirectoryGrant,exchangeDirectoryCode,refreshDirectoryAccess,revokeDirectoryGrant}));
vi.mock('../../modules/core/http',async (original)=>({...await original<typeof import('../../modules/core/http')>(),authenticate}));
vi.mock('../../modules/mcp/tools',()=>({roleOfUser,callTool:vi.fn()}));
vi.mock('../../modules/mcp/public-tools',()=>({DIRECTORY_SCOPES:['classrooms:read','assessments:read','drafts:write','teacher:manage','teacher:records'],directoryTools:()=>[{name:'list_classrooms',securitySchemes:[{scopes:['classrooms:read']}]},{name:'create_test_draft',securitySchemes:[{scopes:['drafts:write']}]}],callDirectoryTool}));
import {registerClient,authorizationMetadata,resourceMetadata,connectionManifest,beginAuthorization,consent,exchangeToken,directoryMcp} from '../../modules/mcp/directory-http';
import {oauthChallenge} from '../../modules/mcp/directory-oauth-policy';
const issuer='https://api.fixture.invalid',frontend='https://app.fixture.invalid',resource=issuer+'/api/mcp/directory';
const query={client_id:'neuroclass-claude',redirect_uri:'https://claude.ai/api/mcp/auth_callback',resource,response_type:'code',state:'abc1234567890000',code_challenge:oauthChallenge('a'.repeat(43)),code_challenge_method:'S256',scope:'classrooms:read'};
const grant={clientId:query.client_id,user:{id:'fixture'},scopes:['classrooms:read']};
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
 it('offers enabled teacher scopes to a scope-less hosted client but never widens explicit read access',async()=>{
   vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED','true');
   vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','true');
   vi.stubEnv('NEUROCLASS_DIRECTORY_DRAFTS_ENABLED','false');
   const expected='classrooms:read assessments:read teacher:manage teacher:records';
   for(const client of [{id:'neuroclass-claude',uri:query.redirect_uri},{id:'neuroclass-chatgpt',uri:'https://chatgpt.com/connector_platform_oauth_redirect'}]){
     const post=(scope?:string)=>registerClient(new Request(issuer+'/api/mcp/oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:[client.uri],token_endpoint_auth_method:'none',...(scope===undefined?{}:{scope})})}));
     expect((await (await post()).json()).scope).toBe(expected);
     expect((await (await post('')).json()).scope).toBe(expected);
     expect((await (await post('classrooms:read assessments:read')).json()).scope).toBe('classrooms:read assessments:read');
     const {scope,...q}=query;
     const begin=(scope?:string)=>beginAuthorization(new Request(issuer+'/api/mcp/oauth/authorize?'+new URLSearchParams({...q,client_id:client.id,redirect_uri:client.uri,...(scope===undefined?{}:{scope})})));
     expect(new URL(begin().headers.get('location')!).searchParams.get('scope')).toBe(expected);
     expect(new URL(begin('').headers.get('location')!).searchParams.get('scope')).toBe(expected);
     expect(new URL(begin('classrooms:read assessments:read').headers.get('location')!).searchParams.get('scope')).toBe('classrooms:read assessments:read');
   }
   const explicit={...query,scope:expected};
   const postConsent=(approvedScopes?:string[])=>consent(new Request(issuer+'/api/mcp/oauth/consent',{method:'POST',headers:{origin:frontend,'content-type':'application/json',authorization:'Bearer fixture'},body:JSON.stringify({approved:true,query:explicit,...(approvedScopes===undefined?{}:{approvedScopes})})}));
   expect((await postConsent()).status).toBe(400);
   expect(issueDirectoryCode).not.toHaveBeenCalled();
   expect((await postConsent(['classrooms:read','assessments:read'])).status).toBe(200);
   expect(issueDirectoryCode).toHaveBeenCalledWith(grant.user,expect.objectContaining({scope:'classrooms:read assessments:read'}),resource,expect.any(Array),issuer);
   expect((await postConsent(expected.split(' '))).status).toBe(200);
   expect(issueDirectoryCode).toHaveBeenLastCalledWith(grant.user,expect.objectContaining({scope:expected}),resource,expect.any(Array),issuer);
 });
 it('rejects client secrets, duplicate request keys and unsupported grants',async()=>{
   const form='grant_type=authorization_code&client_id=neuroclass-claude&redirect_uri='+encodeURIComponent(query.redirect_uri)+'&code=fixture&code_verifier='+('a'.repeat(43));
   const mk=(body:string)=>new Request(issuer+'/api/mcp/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body});
   expect((await exchangeToken(mk(form+'&client_secret=secret'))).status).toBe(400);
   expect((await exchangeToken(mk(form+'&client_id=evil'))).status).toBe(400);
   expect((await exchangeToken(mk('grant_type=client_credentials'))).status).toBe(400);
   expect((await exchangeToken(mk(form))).status).toBe(200);
 });
 it('uses protected-resource discovery instead of a read-only initial challenge',async()=>{
   vi.stubEnv('NEUROCLASS_DIRECTORY_DRAFTS_ENABLED','false');
   for(const enabled of ['false','true']){
     vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED',enabled);
     const response=await directoryMcp(new Request(resource,{method:'POST',body:'{}'}));
     expect(response.status).toBe(401);
     const challenge=response.headers.get('www-authenticate')!;
     expect(challenge).toBe('Bearer resource_metadata="'+issuer+'/.well-known/oauth-protected-resource/api/mcp/directory"');
     // The MCP scope selection strategy prefers the challenge, then metadata.
     const supported=(await resourceMetadata().json()).scopes_supported;
     const scope=/(?:^|,\s*)scope="([^"]+)"/.exec(challenge)?.[1]??supported.join(' ');
     const authorization=beginAuthorization(new Request(issuer+'/api/mcp/oauth/authorize?'+new URLSearchParams({...query,scope})));
     expect(authorization.status).toBe(303);
     const offered=new URL(authorization.headers.get('location')!).searchParams.get('scope');
     expect(offered).toBe(enabled==='true'?'classrooms:read assessments:read teacher:manage teacher:records':'classrooms:read assessments:read');
   }
   expect(issueDirectoryCode).not.toHaveBeenCalled();
 });
 it('challenges unauthenticated clients and filters tool discovery by granted scopes',async()=>{
   const unauth=await directoryMcp(new Request(resource,{method:'POST',body:'{}'}));
   expect(unauth.status).toBe(401);expect(unauth.headers.get('www-authenticate')).toContain('resource_metadata');
   const mk=(method:string,params?:object)=>new Request(resource,{method:'POST',headers:{authorization:'Bearer fixture','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
   const listed=await directoryMcp(mk('tools/list'));expect(await listed.json()).toMatchObject({result:{tools:[{name:'list_classrooms'}]}});
   const result=await directoryMcp(mk('tools/call',{name:'list_classrooms',arguments:{}}));expect(await result.json()).toMatchObject({result:{isError:false}});
 });
 it('discovers and registers a public client by its exact approved callback, without granting data',async()=>{
   const metadata=await authorizationMetadata().json();
   expect(metadata.registration_endpoint).toBe(issuer+'/api/mcp/oauth/register');
   const post=(data:object)=>registerClient(new Request(metadata.registration_endpoint,{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
   }));
   const valid={redirect_uris:[query.redirect_uri],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token']};
   const jwt = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
   const claude = await post({...valid,grant_types:[...valid.grant_types,jwt]});
   expect(claude.status).toBe(201);
   expect((await claude.json()).grant_types).toEqual(valid.grant_types);
   expect((await post({...valid,grant_types:[jwt]})).status).toBe(400);
   const accepted=await post({...valid,client_name:'Untrusted name'});
   expect(accepted.status).toBe(201);
   const result=await accepted.json();
   expect(result).toMatchObject({client_id:query.client_id,client_name:'Claude',token_endpoint_auth_method:'none'});
   expect(result).not.toHaveProperty('client_secret');
   expect(result).not.toHaveProperty('access_token');
   expect(result.scope).toBe('classrooms:read assessments:read');
   expect((await post({...valid,scope:'undeclared:permission'})).status).toBe(400);
   expect((await post({...valid,grant_types:['client_credentials']})).status).toBe(400);
   expect((await post({...valid,redirect_uris:[query.redirect_uri+'?other=1']})).status).toBe(400);
   expect((await post({...valid,redirect_uris:[query.redirect_uri,'https://example.invalid/callback']})).status).toBe(400);
   expect((await post({...valid,token_endpoint_auth_method:'client_secret_basic'})).status).toBe(400);
   vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','false');
   expect((await post({...valid,redirect_uris:['https://chatgpt.com/connector_platform_oauth_redirect']})).status).toBe(400);
   vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','true');
   expect((await (await post({...valid,redirect_uris:['https://chatgpt.com/connector_platform_oauth_redirect']})).json()).client_id).toBe('neuroclass-chatgpt');
   vi.stubEnv('NEUROCLASS_DIRECTORY_OAUTH_ENABLED','false');
   expect((await post(valid)).status).toBe(404);
 });
 it('keeps additional hosted clients read-only and callback-bound', async()=>{
   const uri='https://agent.fixture.invalid/mcp/callback';
   vi.stubEnv('NEUROCLASS_DIRECTORY_EXTRA_CLIENTS', JSON.stringify([{id:'nc-web-other',redirectUri:uri}]));
   const mk=(redirect_uri:string, scope:string)=>new Request(issuer+'/api/mcp/oauth/authorize?'+new URLSearchParams({...query,client_id:'nc-web-other',redirect_uri,scope}));
   expect(beginAuthorization(mk(uri,query.scope)).status).toBe(303);
   expect(beginAuthorization(mk(uri+'2',query.scope)).status).toBe(400);
   vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED','true');
   expect(beginAuthorization(mk(uri,'teacher:manage')).status).toBe(400);
   expect(beginAuthorization(mk(uri,'unrecognized')).status).toBe(400);
 });
 it('supports a single native setup prompt without credentials',async()=>{
   const info=await connectionManifest().json();
   expect(info.setup_prompt).toContain(resource);
   expect(info.setup_prompt).toContain('list_classrooms');
   expect(info.setup_prompt).toContain('automatic registration');
   expect(info.setup_prompt).toContain('native Add MCP');
   expect(info.setup_prompt).not.toMatch(/\.zip|client_secret/i);
   expect(info.setup_prompt).not.toContain('teacher:');
   expect(info.setup_prompt).not.toMatch(/nc_(live|code|access|refresh)_/);
 });
 it('negotiates protocol versions and accepts client metadata on the verification call',async()=>{
   const rpc=(method:string,params:object,version?:string)=>directoryMcp(new Request(resource,{method:'POST',
     headers:{'Content-Type':'application/json',authorization:'Bearer fixture',...(version?{'MCP-Protocol-Version':version}:{})},
     body:JSON.stringify({jsonrpc:'2.0',id:8,method,params})
   }));
   for(const protocolVersion of ['2025-03-26','2025-06-18','2025-11-25']){
     const reply=await rpc('initialize',{protocolVersion,clientInfo:{name:'fixture',version:'1'},capabilities:{}});
     expect(reply.headers.get('MCP-Protocol-Version')).toBe(protocolVersion);
     expect((await reply.json()).result.protocolVersion).toBe(protocolVersion);
   }
   expect((await rpc('tools/list',{},'unsupported')).status).toBe(400);
   const result=await rpc('tools/call',{name:'list_classrooms',arguments:{},_meta:{progressToken:'fixture'}},'2025-11-25');
   expect((await result.json()).result.isError).toBe(false);
   resolveDirectoryGrant.mockResolvedValueOnce({...grant,clientId:'disabled'});
   expect((await rpc('tools/list',{})).status).toBe(401);
 });
 it('keeps the public prompt read-only even when teachers can opt into records',async()=>{
   vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED','true');
   const info=await connectionManifest().json();
   expect(info.setup_prompts.read).toBe(info.setup_prompt);
   expect(info.setup_prompt).not.toContain('teacher:');
   expect(info.setup_prompts.manage).toContain('teacher:manage');
   expect(info.setup_prompts.manage).not.toContain('teacher:records');
   expect(info.setup_prompts.records).toContain('teacher:records');
   vi.stubEnv('NEUROCLASS_DIRECTORY_TEACHER_ENABLED','false');
   expect((await connectionManifest().json()).setup_prompts).not.toHaveProperty('records');
 });
 it('does not register a duplicate, disabled or reserved callback',async()=>{
   const other={id:'nc-web-other',redirectUri:'https://host.fixture.invalid/mcp/callback'};
   const invoke=(redirect:string)=>registerClient(new Request(issuer+'/api/mcp/oauth/register',{
     method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({redirect_uris:[redirect]})
   }));
   const clients='NEUROCLASS_DIRECTORY_EXTRA_CLIENTS';
   vi.stubEnv(clients, JSON.stringify([other,other]));
   expect((await invoke(other.redirectUri)).status).toBe(400);
   vi.stubEnv(clients, JSON.stringify([{...other,redirectUri:query.redirect_uri}]));
   expect((await invoke(query.redirect_uri)).status).toBe(201);
   vi.stubEnv(clients, JSON.stringify([other]));
   expect((await invoke(other.redirectUri)).status).toBe(201);
   vi.stubEnv(clients,'[]');
   expect((await invoke(other.redirectUri)).status).toBe(400);
   resolveDirectoryGrant.mockResolvedValueOnce({...grant,clientId:other.id});
   const stopped=await directoryMcp(new Request(resource,{method:'POST',headers:{authorization:'Bearer fixture'}}));
   expect(stopped.status).toBe(401);
 });
});

describe('published client IDs', () => {
  const claude = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
  const chatgpt = 'https://chatgpt.com/oauth/client.json';
  const callback = 'https://chatgpt.com/connector_platform_oauth_redirect';
  const start = (client_id:string, redirect_uri:string, target=resource) =>
    beginAuthorization(new Request(issuer+'/api/mcp/oauth/authorize?'+new URLSearchParams({
      ...query,client_id,redirect_uri,resource:target,
    })));
  it('preserves the exact published identity, client flag, PKCE and redirect policy', async () => {
    vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','false');
    expect((await authorizationMetadata().json()).client_id_metadata_document_supported).toBe(true);
    const approved=start(claude,query.redirect_uri);
    expect(approved.status).toBe(303);
    expect(new URL(approved.headers.get('location')!).searchParams.get('client_id')).toBe(claude);
    expect(start(claude+'?other=1',query.redirect_uri).status).toBe(400);
    expect(start(claude,callback).status).toBe(400);
    expect(start(chatgpt,callback).status).toBe(400);
    vi.stubEnv('NEUROCLASS_DIRECTORY_CHATGPT_ENABLED','true');
    expect(start(chatgpt,callback).status).toBe(303);
    expect(start(chatgpt,callback,'').status).toBe(400);
    expect(start(chatgpt,query.redirect_uri).status).toBe(400);
  });
  it('passes the unmodified published identity into the exchange and resolves tools',async()=>{
    const form=new URLSearchParams({grant_type:'authorization_code',client_id:claude,
      redirect_uri:query.redirect_uri,resource,code:'fixture',code_verifier:'a'.repeat(43)});
    const exchanged=await exchangeToken(new Request(issuer+'/api/mcp/oauth/token',{method:'POST',body:form}));
    expect(exchanged.status).toBe(200);
    expect(exchangeDirectoryCode.mock.calls.at(-1)?.[0].client_id).toBe(claude);
    resolveDirectoryGrant.mockResolvedValueOnce({...grant,clientId:claude});
    const response=await directoryMcp(new Request(resource,{method:'POST',
      headers:{'Content-Type':'application/json',authorization:'Bearer fixture'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}));
    expect((await response.json()).result.tools.map((t:{name:string})=>t.name)).toContain('list_classrooms');
  });
});
