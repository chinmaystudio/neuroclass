/** Feature-gated Claude custom MCP OAuth endpoints. No production activation by default. */
import { READ_SCOPES, extraClients, registerConnector, setupPrompt } from './connector-setup';
import { z } from 'zod';
import { authenticate,ApiError,rateLimit } from '../core/http';
import { readBoundedJson } from '../../lib/boundedRequest';
import { authorizeDirectoryQuery, type DirectoryAuthorization } from './directory-oauth-policy';
import { CLAUDE_CLIENT,CHATGPT_CLIENT,issueDirectoryCode,exchangeDirectoryCode,refreshDirectoryAccess,resolveDirectoryGrant,revokeDirectoryGrant } from './directory-oauth-service';
import { directoryTools,callDirectoryTool,DIRECTORY_SCOPES } from './public-tools';
import { db } from '../core/http';
import { roleOfUser } from './tools';
import { MCP_BUDGETS, McpDeadlineError, mcpRequest, mcpPhase, currentMcpSignal } from './request-budget';

const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
function config(){
  if(process.env.NEUROCLASS_DIRECTORY_OAUTH_ENABLED!=='true')return null;
  const issuer=process.env.NEUROCLASS_DIRECTORY_ISSUER, frontend=process.env.NEUROCLASS_DIRECTORY_FRONTEND;
  if(!issuer||!frontend)return null;
  try{
    for(const s of [issuer,frontend]){const u=new URL(s);if(u.protocol!=='https:'||u.origin!==s||u.username||u.password)return null}
    return {issuer,frontend,resource:issuer+'/api/mcp/directory',authorization:issuer+'/api/mcp/oauth/authorize',token:issuer+'/api/mcp/oauth/token',metadata:issuer+'/.well-known/oauth-protected-resource/api/mcp/directory'};
  }catch{return null}
}
const jsonResponse=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{...headers,...extra}});
const disabled=()=>jsonResponse({error:'Connector is not enabled.'},404);
const error=(err:unknown)=>{
  if(err instanceof McpDeadlineError)return jsonResponse({error:'temporarily_unavailable',error_description:'NeuroClass did not respond in time. Retry later.'},503,{'Retry-After':'5'});
  if(err instanceof ApiError) return jsonResponse({error:err.code,error_description:err.message},err.status);
  return jsonResponse({error:'invalid_request',error_description:'Invalid connector request.'},400);
};
function params(input:URLSearchParams) {
  const result:Record<string,string>={};
  for(const [k,v] of input){if(Object.prototype.hasOwnProperty.call(result,k)||['__proto__','constructor','prototype'].includes(k))throw new Error('Duplicate or invalid parameter');result[k]=v;}
  return result;
}
function eligibleClients(){const clients=[CLAUDE_CLIENT,...(process.env.NEUROCLASS_DIRECTORY_CHATGPT_ENABLED==='true'?[CHATGPT_CLIENT]:[]), ...extraClients(process.env.NEUROCLASS_DIRECTORY_EXTRA_CLIENTS,[CLAUDE_CLIENT,CHATGPT_CLIENT])];return clients.map(client=>({...client,scopes:client.scopes.filter(scope=>scope==='drafts:write'?process.env.NEUROCLASS_DIRECTORY_DRAFTS_ENABLED==='true':scope.startsWith('teacher:')?process.env.NEUROCLASS_DIRECTORY_TEACHER_ENABLED==='true':true)}))}
// Pin the two published client identities and exact callback pairs.
// Do not fetch arbitrary URLs from client_id. Keep the original identifier
// throughout the grant, token exchange and refresh to prevent client mix-ups.
const CLAUDE_PUBLISHED = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const CHATGPT_PUBLISHED = 'https://chatgpt.com/oauth/client.json';
function oauthClients() {
  const clients = eligibleClients();
  const published = clients.flatMap(client => {
    const id = client.id === CLAUDE_CLIENT.id ? CLAUDE_PUBLISHED :
      client.id === CHATGPT_CLIENT.id ? CHATGPT_PUBLISHED : null;
    return id ? [{ ...client, id }] : [];
  });
  return [...clients, ...published];
}
function displayClient(id:string) {
  return id === CLAUDE_PUBLISHED ? CLAUDE_CLIENT.id : id === CHATGPT_PUBLISHED ? CHATGPT_CLIENT.id : id;
}
function validatedQuery(input:unknown,resource:string):DirectoryAuthorization{
  const q=z.record(z.string()).parse(input);
  // A ChatGPT login hint is never proof of identity and should not be forwarded.
  if(q.login_hint!==undefined){if(q.login_hint.length>320)throw Error('Invalid login hint');delete q.login_hint;}
  if(q.response_mode==='query')delete q.response_mode;
  if(q.scope==='')delete q.scope;
  if(displayClient(q.client_id)===CHATGPT_CLIENT.id&&!q.resource)throw Error('Resource indicator required.');
  const clients=oauthClients();
  const client=clients.find(c=>c.id===q.client_id);
  // RFC 6749 allows a server default when scope is omitted. Offer the enabled
  // subset for this exact client, with teacher permissions independently opt-in.
  // Never widen an explicit scope request.
  return authorizeDirectoryQuery({...q,resource:q.resource??resource,scope:q.scope??client?.scopes.join(' ')??READ_SCOPES.join(' ')},clients,resource);
}
function canonicalQuery(a:DirectoryAuthorization) {
  return {client_id:a.clientId,redirect_uri:a.redirectUri,resource:a.resource,state:a.state,code_challenge:a.codeChallenge,code_challenge_method:'S256',response_type:'code',scope:a.scopes.join(' ')};
}
export function registerClient(request: Request) {
  if (!config()) return disabled();
  return mcpRequest(request.signal, MCP_BUDGETS, async () => {
    try {
      rateLimit('directory-register', 120, 60_000);
      if (request.headers.has('authorization') ||
          request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return jsonResponse({error:'invalid_client_metadata'}, 400);
      }
      const body = await mcpPhase('body', MCP_BUDGETS.bodyMs, () =>
        readBoundedJson(request, 8192, currentMcpSignal()));
      const result = registerConnector(body, eligibleClients());
      return jsonResponse(result.body, result.status);
    } catch (e) { return error(e); }
  });
}

export function authorizationMetadata(){
  const c=config();if(!c)return disabled();
  return jsonResponse({issuer:c.issuer,client_id_metadata_document_supported:true,registration_endpoint:c.issuer+'/api/mcp/oauth/register',authorization_endpoint:c.authorization,token_endpoint:c.token,response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],authorization_response_iss_parameter_supported:true,scopes_supported:eligibleClients()[0].scopes});
}
export function resourceMetadata(request?:Request){
  const c=config();if(!c)return disabled();
  return jsonResponse({resource:c.resource,authorization_servers:[c.issuer],scopes_supported:eligibleClients()[0].scopes,bearer_methods_supported:['header'],neuroclass_clients_supported:eligibleClients().map(client=>client.id)},200,request?.headers.get('origin')===c.frontend?{'Access-Control-Allow-Origin':c.frontend,Vary:'Origin'}:{});
}
/** Public setup instructions for agents; no authentication credentials or account data. */
export function connectionManifest(request?:Request){
  const c=config();if(!c)return disabled();
  const approved=eligibleClients();
  const clients=approved.map(client=>({name:client.label,client_id:client.id,redirect_uri:client.redirectUri,token_endpoint_auth_method:'none',scopes:client.scopes}));
  const setup=setupPrompt(c.resource,approved);
  const prompts:Record<string,string>={read:setup};
  const management=approved[0].scopes.find(s=>s==='teacher:manage');
  const records=approved[0].scopes.find(s=>s==='teacher:records');
  if(management)prompts.manage=setupPrompt(c.resource,approved,[...READ_SCOPES,management]);
  if(management&&records)prompts.records=setupPrompt(c.resource,approved,[...READ_SCOPES,management,records]);
  return jsonResponse({name:'NeuroClass',transport:'streamable-http',url:c.resource,oauth:{authorization_server:c.issuer,authorization_server_metadata:c.issuer+'/.well-known/oauth-authorization-server',resource_metadata:c.metadata,authorization_endpoint:c.authorization,token_endpoint:c.token,grant_type:'authorization_code',pkce_method:'S256',client_registration:'provided',automatic_registration:true,registration_endpoint:c.issuer+'/api/mcp/oauth/register',registration_policy:'exact-approved-redirect',registered_clients:clients,user_consent_required:true},setup_prompt:setup,setup_prompts:prompts,drafts_enabled:process.env.NEUROCLASS_DIRECTORY_DRAFTS_ENABLED==='true',teacher_management_enabled:process.env.NEUROCLASS_DIRECTORY_TEACHER_ENABLED==='true'},200,request?.headers.get('origin')===c.frontend?{'Access-Control-Allow-Origin':c.frontend,Vary:'Origin'}:{});
}
export function beginAuthorization(request:Request){
  const c=config();if(!c)return disabled();
  try{
    const a=validatedQuery(params(new URL(request.url).searchParams),c.resource);
    const consent=new URL(c.frontend+'/connect/neuroclass');
    for(const [k,v] of Object.entries(canonicalQuery(a)))consent.searchParams.set(k,v);
    return new Response(null,{status:303,headers:{...headers,Location:consent.href}});
  }catch(e){return error(e)}
}

function frontendCors(request:Request,c:NonNullable<ReturnType<typeof config>>){
  return request.headers.get('origin')===c.frontend?{'Access-Control-Allow-Origin':c.frontend,'Vary':'Origin','Access-Control-Allow-Methods':'POST, GET, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'}:{};
}
async function consentBounded(request:Request){
  const c=config();if(!c)return disabled();
  const cors=frontendCors(request,c);
  if(!('Access-Control-Allow-Origin' in cors))return jsonResponse({error:'forbidden'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,...cors}});
  try{
    if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new ApiError(415,'Expected JSON.','invalid_request');
    const user=await mcpPhase('authentication',MCP_BUDGETS.authMs,()=>authenticate(request));
    const {approved,query,approvedScopes}=z.object({approved:z.boolean(),query:z.record(z.string()),approvedScopes:z.array(z.enum(DIRECTORY_SCOPES)).min(1).max(DIRECTORY_SCOPES.length).optional()}).strict().parse(await readBoundedJson(request,12_000));
    const a=validatedQuery(query,c.resource);
    if(!approved){
      const url=new URL(a.redirectUri);url.searchParams.set('error','access_denied');url.searchParams.set('state',a.state);url.searchParams.set('iss',c.issuer);
      return jsonResponse({redirect:url.href},200,cors);
    }
    if(approvedScopes&&(new Set(approvedScopes).size!==approvedScopes.length||approvedScopes.some(scope=>!a.scopes.includes(scope))))throw new ApiError(400,'Approved permissions must be a subset of the requested scopes.','invalid_scope');
    if (!approvedScopes && a.scopes.some(scope=>scope==='drafts:write'||scope.startsWith('teacher:'))) throw new ApiError(400,'Explicit teacher permission selection is required.','invalid_scope');
    const chosen=approvedScopes?{...a,scopes:approvedScopes}:a;
    return jsonResponse({redirect:await mcpPhase('consent',MCP_BUDGETS.toolMs,()=>issueDirectoryCode(user,canonicalQuery(chosen),c.resource,oauthClients(),c.issuer))},200,cors);
  }catch(e){const res=error(e);for(const [k,v] of Object.entries(cors))if(v)res.headers.set(k,v);return res}
}
async function boundedForm(request:Request){
  if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/x-www-form-urlencoded'))throw new ApiError(415,'Expected form data.','invalid_request');
  if(!request.body)throw new Error('Missing request');
  const reader=request.body.getReader();const signal=currentMcpSignal();const cancel=()=>{void reader.cancel().catch(()=>undefined)};signal?.addEventListener('abort',cancel,{once:true});const chunks:Uint8Array[]=[];let size=0;
  try{signal?.throwIfAborted();for(;;){const r=await reader.read();signal?.throwIfAborted();if(r.done)break;size+=r.value.byteLength;if(size>8192){await reader.cancel();throw new ApiError(413,'Request too large.','invalid_request')};chunks.push(r.value)}}finally{signal?.removeEventListener('abort',cancel);reader.releaseLock()}
  const payload=Buffer.concat(chunks);return params(new URLSearchParams(payload.toString('utf8')));
}
async function exchangeTokenBounded(request:Request){
  const c=config();if(!c)return disabled();
  try{
    // Instance-local throttle complements one-time durable code and refresh checks.
    rateLimit('directory-token',180,60_000);
    if(request.headers.has('authorization'))throw new ApiError(400,'This public OAuth client uses PKCE, not client credentials.','invalid_client');
    const raw=await mcpPhase('body',MCP_BUDGETS.bodyMs,()=>boundedForm(request));
    if(displayClient(raw.client_id)===CHATGPT_CLIENT.id&&!raw.resource)return jsonResponse({error:'invalid_target'},400);
    if(raw.grant_type==='authorization_code'){
      const input=z.object({grant_type:z.literal('authorization_code'),client_id:z.string(),redirect_uri:z.string(),code:z.string(),code_verifier:z.string(),resource:z.string().optional()}).strict().parse(raw);
      return jsonResponse(await mcpPhase('token',MCP_BUDGETS.toolMs,()=>exchangeDirectoryCode({client_id:input.client_id!,redirect_uri:input.redirect_uri!,code:input.code!,code_verifier:input.code_verifier!,resource:input.resource??c.resource},c.resource,oauthClients())));
    }
    if(raw.grant_type==='refresh_token'){
      const input=z.object({grant_type:z.literal('refresh_token'),client_id:z.string(),refresh_token:z.string(),resource:z.string().optional()}).strict().parse(raw);
      return jsonResponse(await mcpPhase('token',MCP_BUDGETS.toolMs,()=>refreshDirectoryAccess({client_id:input.client_id!,refresh_token:input.refresh_token!,resource:input.resource??c.resource},c.resource,oauthClients())));
    }
    return jsonResponse({error:'unsupported_grant_type'},400);
  }catch(e){return error(e)}
}
async function connectionsBounded(request:Request){
  const c=config();if(!c)return disabled();
  const cors=frontendCors(request,c);
  if(!('Access-Control-Allow-Origin' in cors))return jsonResponse({error:'forbidden'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,...cors}});
  try{
    const user=await mcpPhase('authentication',MCP_BUDGETS.authMs,()=>authenticate(request));
    if(request.method==='GET'){
      const {data,error:e}=await db().from('nc_mcp_oauth_grants').select('id,client_id,scopes,created_at,expires_at').eq('user_id',user.id).eq('resource',c.resource).is('revoked_at',null).not('code_consumed_at','is',null).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(50);
      if(e)throw new ApiError(503,'Unable to list connections.','unavailable');
      const clients=eligibleClients();
      // Keep disabled grants visible for revocation, but never advertise disabled permissions.
      const connections=(data??[]).map(row=>{
        const client_id=displayClient(row.client_id);
        const policy=clients.find(client=>client.id===client_id);
        const scopes=policy && Array.isArray(row.scopes)
          ? policy.scopes.filter(scope=>row.scopes.includes(scope)) : [];
        return {...row,client_id,scopes};
      });
      return jsonResponse({connections},200,cors);
    }
    const {id}=z.object({id:z.string().uuid()}).strict().parse(await readBoundedJson(request,4096));
    return jsonResponse(await revokeDirectoryGrant(user,id),200,cors);
  }catch(e){const res=error(e);for(const [k,v] of Object.entries(cors))if(v)res.headers.set(k,v);return res}
}
async function directoryMcpBounded(request:Request){
  const c=config();if(!c)return disabled();
  const origin=request.headers.get('origin');
  if(origin&&origin!=='https://claude.ai'&&!(process.env.NEUROCLASS_DIRECTORY_CHATGPT_ENABLED==='true'&&origin==='https://chatgpt.com')&&origin!==c.frontend)return jsonResponse({error:'forbidden'},403);
  const cors:Record<string,string>=origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization, Mcp-Protocol-Version, Mcp-Session-Id','Access-Control-Expose-Headers':'WWW-Authenticate, Mcp-Protocol-Version'}:{};
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  const bearer=/^Bearer (\S+)$/i.exec(request.headers.get('authorization')??'')?.[1];
  let resolved;
  try{resolved=bearer?await mcpPhase('authentication',MCP_BUDGETS.authMs,()=>resolveDirectoryGrant(bearer,c.resource)):null}catch{return jsonResponse({error:'temporarily_unavailable'},503,{...cors,'Retry-After':'5'})}
  const policy = resolved && oauthClients().find(client => client.id === resolved.clientId);
  const grant=resolved && policy ? {...resolved,scopes:resolved.scopes.filter(s=>policy.scopes.includes(s))}:null;
  // Do not force read-only scopes in the initial challenge. MCP clients
  // prefer the challenge scope over protected-resource metadata, so this
  // would prevent a teacher from ever being offered the optional scopes.
  // Discovery advertises capabilities; consent and role checks grant them.
  if(!grant?.scopes.length)return jsonResponse({error:'unauthorized'},401,{...cors,'WWW-Authenticate':'Bearer resource_metadata="'+c.metadata+'"'});
  if(request.method==='GET')return jsonResponse({error:'method_not_allowed'},405,{...cors,Allow:'POST, OPTIONS'});
  try{
    rateLimit('directory-mcp:'+grant.user.id,60,60_000);
    const raw=await mcpPhase('body',MCP_BUDGETS.bodyMs,()=>readBoundedJson(request,1_000_000,currentMcpSignal()));
    const r=z.object({jsonrpc:z.literal('2.0'),id:z.union([z.string(),z.number(),z.null()]).optional(),method:z.string().max(128),params:z.unknown().optional(),_meta:z.record(z.unknown()).optional()}).strict().parse(raw);
    const incoming = request.headers.get('MCP-Protocol-Version');
    if (incoming !== null && !['2025-03-26','2025-06-18','2025-11-25'].includes(incoming))
      return jsonResponse({error:'unsupported_protocol_version'},400,cors);
    if(r.id===undefined)return new Response(null,{status:202,headers:{...headers,...cors}});
    const requested = r.method === 'initialize'
      ? (r.params as {protocolVersion?: unknown} | null)?.protocolVersion
      : incoming ?? '2025-03-26';
    const version = requested === '2025-11-25' || requested === '2025-03-26' ? requested : '2025-06-18';
    const reply=(result:unknown)=>jsonResponse({jsonrpc:'2.0',id:r.id,result},200,{...cors,'Mcp-Protocol-Version':version});
    if(r.method==='initialize')return reply({protocolVersion:version,capabilities:{tools:{listChanged:false}},serverInfo:{name:'neuroclass-directory',version:'1.0.0'},instructions:'NeuroClass lets you list classrooms and assessment metadata; teachers with explicitly authorized management scopes can create, edit, publish and grade their own classroom assessments. Obtain explicit approval before consequential actions.'});
    if(r.method==='ping')return reply({});
    // Some hosts probe optional lists during their initial scan.
    if(r.method==='resources/list')return reply({resources:[]});
    if(r.method==='resources/templates/list')return reply({resourceTemplates:[]});
    if(r.method==='prompts/list')return reply({prompts:[]});
    if(r.method==='tools/list'){
      const role=await mcpPhase('role',MCP_BUDGETS.authMs,()=>roleOfUser(grant.user));
      if(!role)return reply({tools:[]});
      return reply({tools:directoryTools(grant.scopes,role).filter(t=>t.securitySchemes.every(s=>s.scopes.every(scope=>grant.scopes.includes(scope)))&&(role==='teacher'||!t.name.startsWith('create_')))});
    }
    if(r.method==='tools/call'){
      const input=z.object({name:z.string(),arguments:z.unknown().optional(),_meta:z.record(z.unknown()).optional()}).strict().parse(r.params);
      try{const result=await mcpPhase('tool',MCP_BUDGETS.toolMs,()=>callDirectoryTool(grant,input.name,input.arguments??{}));return reply({content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result,isError:false})}catch(e){return reply({content:[{type:'text',text:e instanceof McpDeadlineError?'NeuroClass timed out. Check current state before retrying a write.':e instanceof ApiError?e.message:'Unable to complete tool request.'}],isError:true})}
    }
    return jsonResponse({jsonrpc:'2.0',id:r.id,error:{code:-32601,message:'Method not found.'}},200,cors);
  }catch(e){return error(e)}
}

export function directoryMcp(request:Request){return mcpRequest(request.signal,MCP_BUDGETS,()=>directoryMcpBounded(request))}
export function consent(request:Request){return mcpRequest(request.signal,MCP_BUDGETS,()=>consentBounded(request))}
export function exchangeToken(request:Request){return mcpRequest(request.signal,MCP_BUDGETS,()=>exchangeTokenBounded(request))}
export function connections(request:Request){return mcpRequest(request.signal,MCP_BUDGETS,()=>connectionsBounded(request))}
