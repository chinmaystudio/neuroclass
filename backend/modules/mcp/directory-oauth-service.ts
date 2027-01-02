/** Directory OAuth grants use PKCE and are separate from personal access tokens. */
import type { User } from '@supabase/supabase-js';
import { db, badRequest, forbidden, ApiError, rateLimit, type AuthedUser } from '../core/http';
import { roleOfUser } from './tools';
import { DIRECTORY_SCOPES, type DirectoryGrant } from './public-tools';
import { authorizeDirectoryQuery, oauthChallenge, createDirectorySecret, hashDirectorySecret, approvedRedirect, type DirectoryScope, type DirectoryClient } from './directory-oauth-policy';

export const CLAUDE_CLIENT: DirectoryClient = {
  id: 'neuroclass-claude', label: 'Claude',
  redirectUri: 'https://claude.ai/api/mcp/auth_callback',
  scopes: DIRECTORY_SCOPES,
};
export const CHATGPT_CLIENT: DirectoryClient = { id:'neuroclass-chatgpt',label:'ChatGPT',redirectUri:'https://chatgpt.com/connector_platform_oauth_redirect',scopes:DIRECTORY_SCOPES };
const HOUR=3600, DAYS=30*24*HOUR, CODE_TTL=300;
const validScope=(x: unknown): x is DirectoryScope => typeof x==='string' && (DIRECTORY_SCOPES as readonly string[]).includes(x);
const fail=()=>new ApiError(400,'Invalid or expired authorization grant.','invalid_grant');
function hashes() {
  const access=createDirectorySecret('nc_access_'), refresh=createDirectorySecret('nc_refresh_');
  return {access,refresh,accessHash:hashDirectorySecret(access,'nc_access_')!,refreshHash:hashDirectorySecret(refresh,'nc_refresh_')!};
}
function response(pair: ReturnType<typeof hashes>, scopes: unknown) {
  if(!Array.isArray(scopes)||!scopes.length||!scopes.every(validScope)) throw fail();
  return { access_token:pair.access, token_type:'Bearer', expires_in:HOUR, refresh_token:pair.refresh, scope:scopes.join(' ') };
}

/** Only call from an explicitly approved first-party consent request, after verifying its session and origin. */
export async function issueDirectoryCode(user:AuthedUser,request:unknown,resource:string,clients:readonly DirectoryClient[]=[CLAUDE_CLIENT],issuer?:string) {
  rateLimit('mcp-oauth-consent:'+user.id,10,60_000);
  const authorization=authorizeDirectoryQuery(request,clients,resource);
  const role=await roleOfUser(user);
  if(!role) throw forbidden('Choose your NeuroClass role before connecting.');
  if(role!=='teacher' && authorization.scopes.some(s=>s==='drafts:write'||s.startsWith('teacher:'))) throw forbidden('Student accounts cannot grant teacher permissions.');
  const code=createDirectorySecret('nc_code_');
  const {error}=await db().from('nc_mcp_oauth_grants').insert({
    user_id:user.id,client_id:authorization.clientId,redirect_uri:authorization.redirectUri,resource:authorization.resource,
    scopes:authorization.scopes,code_hash:hashDirectorySecret(code,'nc_code_'),code_challenge:authorization.codeChallenge,
    code_expires_at:new Date(Date.now()+CODE_TTL*1000).toISOString(),expires_at:new Date(Date.now()+DAYS*1000).toISOString(),
  });
  if(error) throw new ApiError(503,'Unable to start connector authorization.','unavailable');
  return approvedRedirect(authorization,code,issuer);
}

export async function exchangeDirectoryCode(input:{client_id:string;redirect_uri:string;code:string;code_verifier:string;resource:string},resource:string,clients:readonly DirectoryClient[]=[CLAUDE_CLIENT]) {
  const client=clients.find(c=>c.id===input.client_id);
  const hash=hashDirectorySecret(input.code,'nc_code_');
  if(!client||!hash||input.redirect_uri!==client.redirectUri||input.resource!==resource) throw fail();
  let challenge:string;
  try {challenge=oauthChallenge(input.code_verifier)} catch {throw fail()}
  const pair=hashes();
  const {data,error}=await db().rpc('nc_mcp_oauth_exchange',{p_code_hash:hash,p_client_id:client.id,p_redirect_uri:client.redirectUri,p_resource:resource,p_challenge:challenge,p_access_hash:pair.accessHash,p_refresh_hash:pair.refreshHash});
  if(error) throw new ApiError(503,'Connector authorization is temporarily unavailable.','unavailable');
  return response(pair,data);
}

export async function refreshDirectoryAccess(input:{client_id:string;refresh_token:string;resource:string},resource:string,clients:readonly DirectoryClient[]=[CLAUDE_CLIENT]) {
  const client=clients.find(c=>c.id===input.client_id);
  const hash=hashDirectorySecret(input.refresh_token,'nc_refresh_');
  if(!client||!hash||input.resource!==resource) throw fail();
  const pair=hashes();
  const {data,error}=await db().rpc('nc_mcp_oauth_refresh',{p_refresh_hash:hash,p_client_id:client.id,p_resource:resource,p_access_hash:pair.accessHash,p_next_refresh_hash:pair.refreshHash});
  if(error) throw new ApiError(503,'Connector authorization is temporarily unavailable.','unavailable');
  return response(pair,data);
}

export async function resolveDirectoryGrant(token:string,resource:string):Promise<(DirectoryGrant & {clientId:string})|null> {
  const hash=hashDirectorySecret(token,'nc_access_');
  if(!hash) return null;
  const {data:r,error}=await db().from('nc_mcp_oauth_grants').select('client_id,user_id,scopes,revoked_at,expires_at,access_expires_at,resource,code_consumed_at')
    .eq('access_hash',hash).eq('resource',resource).maybeSingle();
  if(error) throw new ApiError(503,'Connector authentication is temporarily unavailable.','unavailable');
  if(!r||typeof r.client_id!=='string'||!r.client_id||r.revoked_at||!r.code_consumed_at||r.resource!==resource||!(Date.parse(r.expires_at)>Date.now())||!(Date.parse(r.access_expires_at)>Date.now())||!Array.isArray(r.scopes)||!r.scopes.length||!r.scopes.every(validScope))return null;
  const {data:profile,error:profileError}=await db().from('users').select('uid,email,role').eq('uid',r.user_id).maybeSingle();
  if(profileError) throw new ApiError(503,'Connector authentication is temporarily unavailable.','unavailable');
  if(!profile||profile.uid!==r.user_id||!['teacher','student'].includes(profile.role))return null;
  const user:AuthedUser={authSource:'mcp',id:profile.uid,email:profile.email??null,user:{id:profile.uid,email:profile.email,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{role:profile.role},created_at:''} as User};
  return {user,clientId:r.client_id,scopes:r.scopes.filter((scope: DirectoryScope)=>profile.role==='teacher'||(scope!=='drafts:write'&&!scope.startsWith('teacher:')))};
}
export async function revokeDirectoryGrant(user:AuthedUser,id:string) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw badRequest('Invalid connection.');
  const {error}=await db().from('nc_mcp_oauth_grants').update({revoked_at:new Date().toISOString()}).eq('id',id).eq('user_id',user.id).is('revoked_at',null);
  if(error)throw new ApiError(503,'Unable to disconnect.','unavailable');
  return {revoked:true};
}
