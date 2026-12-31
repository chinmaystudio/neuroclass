// Runs against an in-memory PostgreSQL WASM engine, never Supabase.
// Install the pinned package in a separate folder and set NC_PGLITE_SANDBOX to it.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.NC_PGLITE_SANDBOX;
if(!dir)throw Error('Set NC_PGLITE_SANDBOX to the separate local npm sandbox.');
const require=createRequire(resolve(dir,'package.json'));
const {PGlite}=require('@electric-sql/pglite');
const pg=new PGlite();
const sql=await readFile(new URL('../supabase/migrations/20261231000100_directory_oauth_candidate.sql',import.meta.url),'utf8');
const uid='00000000-0000-4000-8000-000000000081',resource='https://fixture.invalid/api/mcp/directory',client='neuroclass-claude',redirect='https://claude.ai/api/mcp/auth_callback',challenge='A'.repeat(43);
const hash=c=>c.repeat(64);
try{
 await pg.exec("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);");
 await pg.query('INSERT INTO auth.users VALUES ($1)',[uid]);
 await pg.exec(sql);
 await pg.exec('SET ROLE service_role');
 await pg.query("INSERT INTO public.nc_mcp_oauth_grants(user_id,client_id,redirect_uri,resource,scopes,code_hash,code_challenge,code_expires_at,expires_at) VALUES($1,$2,$3,$4,ARRAY['classrooms:read']::text[],$5,$6,now()+interval '5 minutes',now()+interval '30 days')",[uid,client,redirect,resource,hash('a'),challenge]);
 const exchange=async(ch=challenge,res=resource,access=hash('b'),refresh=hash('c'))=>(await pg.query('SELECT public.nc_mcp_oauth_exchange($1,$2,$3,$4,$5,$6,$7) AS scopes',[hash('a'),client,redirect,res,ch,access,refresh])).rows[0].scopes;
 assert.equal(await exchange('B'.repeat(43)),null);
 assert.equal(await exchange(challenge,'https://attacker.invalid/'),null);
 assert.deepEqual(await exchange(),['classrooms:read']);
 assert.equal(await exchange(challenge,resource,hash('d'),hash('e')),null);
 let row=(await pg.query('SELECT access_hash,code_consumed_at,revoked_at FROM public.nc_mcp_oauth_grants')).rows[0];
 assert.equal(row.access_hash,hash('b'));assert.ok(row.code_consumed_at);assert.equal(row.revoked_at,null);
 const refresh=async(old,next,access)=>(await pg.query('SELECT public.nc_mcp_oauth_refresh($1,$2,$3,$4,$5) AS scopes',[old,client,resource,access,next])).rows[0].scopes;
 assert.deepEqual(await refresh(hash('c'),hash('d'),hash('e')),['classrooms:read']);
 row=(await pg.query('SELECT access_hash,revoked_at FROM public.nc_mcp_oauth_grants')).rows[0];assert.equal(row.access_hash,hash('e'));
 assert.equal(await refresh(hash('c'),hash('f'),hash('0')),null);
 row=(await pg.query('SELECT revoked_at FROM public.nc_mcp_oauth_grants')).rows[0];assert.ok(row.revoked_at);
 assert.equal(await refresh(hash('d'),hash('f'),hash('0')),null);
 await pg.exec('RESET ROLE; SET ROLE anon');
 await assert.rejects(()=>pg.query('SELECT * FROM public.nc_mcp_oauth_grants'),/permission denied/);
 await assert.rejects(()=>pg.query('SELECT public.nc_mcp_oauth_exchange($1,$2,$3,$4,$5,$6,$7)',[hash('a'),client,redirect,resource,challenge,hash('b'),hash('c')]),/permission denied/);
 await pg.exec('RESET ROLE; SET ROLE authenticated');
 await assert.rejects(()=>pg.query('SELECT * FROM public.nc_mcp_oauth_refresh_tokens'),/permission denied/);
 await pg.exec('RESET ROLE');
 console.log('PASS: PostgreSQL migration, exact PKCE and resource, one-use authorization code, refresh rotation and replay revocation, restricted role grants.');
}finally{await pg.close()}
