/**
 * Pure OAuth authorization-code policy for the future directory endpoint.
 * No route is registered, no credentials accepted from the browser beyond
 * the normal first-party sign-in, and no production settings are changed.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { DIRECTORY_SCOPES } from './public-tools';

export type DirectoryScope = typeof DIRECTORY_SCOPES[number];
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const verifierPattern = /^[A-Za-z0-9._~-]{43,128}$/;
export type DirectoryClient = { id:string; label:string; redirectUri:string; scopes:readonly DirectoryScope[] };
export type DirectoryAuthorization = {
  clientId:string; clientLabel:string; redirectUri:string; resource:string;
  state:string; codeChallenge:string; scopes:DirectoryScope[];
};
const string = z.string().min(1).max(2048);
const querySchema=z.object({
  client_id:string, redirect_uri:string, resource:string,
  response_type:z.literal('code'), state:z.string().min(16).max(1024),
  code_challenge:z.string().regex(tokenPattern), code_challenge_method:z.literal('S256'),
  scope:z.string().min(1).max(256)
}).strict();
function httpsUrl(value:string) {
  try {const u=new URL(value); return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash && u.href===value;} catch{return false;}
}
export function authorizeDirectoryQuery(input:unknown,clients:readonly DirectoryClient[],resource:string):DirectoryAuthorization {
  const query=querySchema.parse(input);
  const client=clients.find(c=>c.id===query.client_id);
  if(!client || !httpsUrl(client.redirectUri) || query.redirect_uri!==client.redirectUri) throw new Error('Invalid OAuth client or redirect URI.');
  if(!httpsUrl(resource) || query.resource!==resource) throw new Error('Invalid OAuth resource.');
  const scopes=query.scope.split(' ');
  if(scopes.length!==new Set(scopes).size || scopes.some(s=>!DIRECTORY_SCOPES.includes(s as DirectoryScope)||!client.scopes.includes(s as DirectoryScope))) throw new Error('Invalid OAuth scopes.');
  return {clientId:client.id,clientLabel:client.label,redirectUri:client.redirectUri,resource,state:query.state,codeChallenge:query.code_challenge,scopes:scopes as DirectoryScope[]};
}
export function oauthChallenge(verifier:string) {
  if(!verifierPattern.test(verifier)) throw new Error('Invalid PKCE verifier.');
  return createHash('sha256').update(verifier,'ascii').digest('base64url');
}
export function matchesChallenge(verifier:unknown,storedChallenge:unknown):boolean {
  if(typeof verifier!=='string'||typeof storedChallenge!=='string'||!verifierPattern.test(verifier)||!tokenPattern.test(storedChallenge))return false;
  return timingSafeEqual(Buffer.from(oauthChallenge(verifier),'ascii'),Buffer.from(storedChallenge,'ascii'));
}
export function createDirectorySecret(prefix:'nc_code_'|'nc_access_'|'nc_refresh_') {
  return prefix+randomBytes(32).toString('base64url');
}
export function hashDirectorySecret(value:unknown,prefix:'nc_code_'|'nc_access_'|'nc_refresh_'):string|null {
  if(typeof value!=='string'||!value.startsWith(prefix)||!tokenPattern.test(value.slice(prefix.length)))return null;
  return createHash('sha256').update(value,'ascii').digest('hex');
}
export function approvedRedirect(authorization:DirectoryAuthorization,code:string,issuer?:string):string {
  if(!hashDirectorySecret(code,'nc_code_')) throw new Error('Invalid authorization code.');
  if(!httpsUrl(authorization.redirectUri)) throw new Error('Invalid redirect.');
  const url=new URL(authorization.redirectUri);
  if(url.searchParams.has('code')||url.searchParams.has('state')||url.searchParams.has('error'))throw new Error('Callback URL has reserved parameters.');
  url.searchParams.set('code',code);url.searchParams.set('state',authorization.state);
  if(issuer){if(!httpsUrl(issuer+'/')||new URL(authorization.resource).origin!==issuer)throw new Error('Invalid OAuth issuer.');url.searchParams.set('iss',issuer)}
  return url.href;
}
