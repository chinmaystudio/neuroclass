// Run with Node 22+. Public discovery, registration and consent redirect only.
// Does not authenticate, follow the consent redirect or read classroom data.
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';

const base = new URL(process.argv[2] ?? 'https://neuroclass-swart.vercel.app');
const issuer = base.origin;
assert.equal(base.protocol, 'https:');
assert.equal(base.href, issuer + '/');
const url = issuer + '/api/mcp/directory';
const get = async (target, init = {}, expected = 200) => {
  const response = await fetch(target, { ...init, redirect: 'manual', signal: AbortSignal.timeout(12_000) });
  assert.equal(response.status, expected, target + ' returned ' + response.status);
  return response;
};
const manifest = await (await get(issuer+'/.well-known/neuroclass-mcp.json')).json();
assert.equal(manifest.url, url);
assert.ok(manifest.setup_prompt.includes(url) && manifest.setup_prompt.includes('list_classrooms'));
const challenge = await get(url, {method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}, 401);
assert.ok(challenge.headers.get('www-authenticate')?.includes('resource_metadata="'+issuer+'/.well-known/oauth-protected-resource/api/mcp/directory"'));
const meta = await (await get(issuer+'/.well-known/oauth-protected-resource/api/mcp/directory')).json();
assert.equal(meta.resource, url);
assert.deepEqual(meta.authorization_servers, [issuer]);
const as = await (await get(issuer+'/.well-known/oauth-authorization-server')).json();
assert.equal(as.issuer, issuer);
assert.equal(as.registration_endpoint, issuer+'/api/mcp/oauth/register');
assert.equal(as.authorization_endpoint, issuer+'/api/mcp/oauth/authorize');
assert.ok(as.code_challenge_methods_supported.includes('S256'));
const register = (uri, status) => get(as.registration_endpoint, {method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({redirect_uris:[uri],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token']})},status);
await register('https://unapproved.invalid/callback',400);
assert.ok(manifest.oauth.registered_clients.length);
for(const client of manifest.oauth.registered_clients){
  const registered = await (await register(client.redirect_uri,201)).json();
  assert.equal(registered.client_id,client.client_id);
  assert.equal(registered.client_secret,undefined);
  assert.equal(registered.access_token,undefined);
  const state=randomBytes(24).toString('base64url');
  const query=new URLSearchParams({response_type:'code',state,redirect_uri:client.redirect_uri,resource:url,
    client_id:registered.client_id,scope:'classrooms:read assessments:read',code_challenge_method:'S256',
    code_challenge:createHash('sha256').update(randomBytes(32).toString('base64url')).digest('base64url')});
  const response=await get(as.authorization_endpoint+'?'+query.toString(),{},303);
  const target=new URL(response.headers.get('location'));
  assert.equal(target.protocol,'https:');
  assert.equal(target.pathname,'/connect/neuroclass');
  assert.equal(target.searchParams.get('state'),state);
  assert.equal(target.searchParams.get('redirect_uri'),client.redirect_uri);
  console.log(client.name+': registration and consent redirect OK');
}
console.log('Public MCP checks passed; sign-in, token exchange and tool calls still require a real client.');
