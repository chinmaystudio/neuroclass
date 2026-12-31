import {describe,it,expect} from 'vitest';
import {authorizeDirectoryQuery,oauthChallenge,matchesChallenge,createDirectorySecret,hashDirectorySecret,approvedRedirect} from '../../modules/mcp/directory-oauth-policy';
const verifier='x'.repeat(43);
const resource='https://fixture.invalid/api/mcp/directory';
const redirectUri='https://client.example.invalid/callback';
const clients=[{id:'test-client',label:'Test client',redirectUri,scopes:['classrooms:read','assessments:read'] as const}];
const query={client_id:'test-client',redirect_uri:redirectUri,resource,response_type:'code',state:'0123456789abcdef',code_challenge:oauthChallenge(verifier),code_challenge_method:'S256',scope:'classrooms:read assessments:read'};
describe('directory OAuth policy',()=>{
 it('binds the request to a registered exact callback and resource',()=>expect(authorizeDirectoryQuery(query,clients,resource)).toMatchObject({clientId:'test-client',redirectUri,resource,scopes:['classrooms:read','assessments:read']}));
 it('rejects unknown client, callback, resource, plain PKCE and implicit grants',()=>{
  for(const change of [{client_id:'other'},{redirect_uri:redirectUri+'/evil'},{redirect_uri:'https://evil.invalid/'},{resource:'https://evil.invalid/'},{code_challenge_method:'plain'},{response_type:'token'},{state:'short'}]) expect(()=>authorizeDirectoryQuery({...query,...change},clients,resource)).toThrow();
 });
 it('rejects escalation and duplicate scopes',()=>{
  for(const scope of ['drafts:write','classrooms:read classrooms:read','classrooms:read unknown']) expect(()=>authorizeDirectoryQuery({...query,scope},clients,resource)).toThrow();
 });
 it('validates PKCE and rejects wrong/malformed verifier',()=>{
  expect(matchesChallenge(verifier,query.code_challenge)).toBe(true);
  expect(matchesChallenge('y'.repeat(43),query.code_challenge)).toBe(false);
  expect(matchesChallenge('bad',query.code_challenge)).toBe(false);
  expect(matchesChallenge(verifier,'bad')).toBe(false);
 });
 it('uses independently generated typed opaque secrets with hashed storage',()=>{
  const code=createDirectorySecret('nc_code_'),other=createDirectorySecret('nc_code_'),access=createDirectorySecret('nc_access_');
  expect(code).not.toBe(other);expect(hashDirectorySecret(code,'nc_code_')).toMatch(/^[a-f0-9]{64}$/);
  expect(hashDirectorySecret(access,'nc_code_')).toBeNull();expect(hashDirectorySecret(code,'nc_access_')).toBeNull();
 });
 it('returns only code and state to the validated callback',()=>{
  const code=createDirectorySecret('nc_code_');
  const url=new URL(approvedRedirect(authorizeDirectoryQuery(query,clients,resource),code));
  expect(url.origin+url.pathname).toBe(redirectUri);
  expect(url.searchParams.get('code')).toBe(code);
  expect(url.searchParams.get('state')).toBe(query.state);
  expect(url.searchParams.has('access_token')).toBe(false);
 });
});

it('binds RFC 9207 issuer to the resource origin and returns it on the exact callback',()=>{const grant=authorizeDirectoryQuery(query,clients,resource);const code=createDirectorySecret('nc_code_');expect(new URL(approvedRedirect(grant,code,'https://fixture.invalid')).searchParams.get('iss')).toBe('https://fixture.invalid');expect(()=>approvedRedirect(grant,code,'https://attacker.invalid')).toThrow();});
