// Isolated consent-page browser regression: all requests intercepted, no real accounts.
import assert from 'node:assert/strict';
import {build} from 'vite';
import {chromium} from 'playwright-core';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
const origin='https://neuroclass.pages.dev',auth='https://auth-fixture.invalid',api='https://backend-fixture.invalid';
process.env.VITE_SUPABASE_URL=auth;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='synthetic-public';
process.env.VITE_API_URL=api;
const fixture=await mkdtemp(join(tmpdir(),'nc-teacher-consent-'));
await build({mode:'test',build:{outDir:fixture,emptyOutDir:false},logLevel:'error'});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
const uid='00000000-0000-4000-8000-000000000073',exp=Math.floor(Date.now()/1000)+3600;
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp,iat:exp-3600,role:'authenticated',aud:'authenticated'})+'.c3ludGhldGlj';
const user={id:uid,email:'synthetic@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},identities:[],created_at:'2026-11-01T00:00:00Z'};
const session={access_token:token,refresh_token:'synthetic-refresh',expires_at:exp,expires_in:3600,token_type:'bearer',user};
const read=['classrooms:read','assessments:read'],all=[...read,'teacher:manage','teacher:records'];
const callback='https://claude.ai/api/mcp/auth_callback',state='synthetic-consent-state';
async function boundedClose(close){let timer;try{await Promise.race([close(),new Promise(r=>{timer=setTimeout(()=>{console.warn('Synthetic browser shutdown timed out');r()},5000)})])}finally{clearTimeout(timer)}}
try{
 for(const [scenario,role,scopes,chosen] of [
   ['teacher explicitly grants management and records','teacher',all,all],
   ['teacher chooses read only','teacher',all,read],
   ['student cannot grant teacher permissions','student',all,read],
   ['explicit read-only request','teacher',read,read],
 ]){
   const ctx=await browser.newContext({serviceWorkers:'block'});
   try{
     await ctx.addInitScript(s=>localStorage.setItem('sb-auth-fixture-auth-token',JSON.stringify(s)),session);
     let posted;
     await ctx.route('**/*',async r=>{
       const u=new URL(r.request().url()),method=r.request().method();
       if(u.origin===origin){
         const rel=u.pathname.startsWith('/assets/')?u.pathname.slice(1):extname(u.pathname)?u.pathname.slice(1):'portal.html';const file=resolve(fixture,rel);if(!file.startsWith(fixture+sep))return r.abort();
         const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml'}[extname(file)]||'application/octet-stream';
         try{return await r.fulfill({status:200,contentType:mime,body:await readFile(file)})}catch{return r.fulfill({status:404,body:'missing'})}
       }
       const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
       const reply=(json,status=200)=>r.fulfill({json,status,headers});
       if(method==='OPTIONS')return r.fulfill({status:204,headers});
       if(u.origin===auth){
         if(u.pathname==='/auth/v1/user')return reply(user);
         if(u.pathname==='/rest/v1/users')return reply([{role,role_chosen_at:'2026-01-01T00:00:00Z'}]);
         return reply([]);
       }
       if(u.origin===api&&u.pathname==='/api/mcp/oauth/consent'){
         posted=r.request().postDataJSON();
         return reply({redirect:callback+'?code=synthetic-only&state='+state+'&iss='+encodeURIComponent(api)});
       }
       if(u.href.startsWith(callback+'?'))return r.fulfill({status:200,contentType:'text/plain',body:'Synthetic callback'});
       return r.abort();
     });
     const page=await ctx.newPage();page.setDefaultTimeout(20000);
     const query=new URLSearchParams({client_id:'neuroclass-claude',redirect_uri:callback,response_type:'code',resource:api+'/api/mcp/directory',state,code_challenge:'A'.repeat(43),code_challenge_method:'S256',scope:scopes.join(' ')});
     await page.goto(origin+'/connect/neuroclass?'+query,{waitUntil:'domcontentloaded'});
     const allow=page.getByRole('button',{name:'Allow read-only access'});
     await allow.waitFor();assert.equal(posted,undefined);
     if(role==='teacher'&&scopes===all){
       const checks=page.getByRole('checkbox');assert.equal(await checks.count(),2);assert.equal(await checks.nth(0).isChecked(),false);assert.equal(await checks.nth(1).isChecked(),false);
       if(chosen===all){await checks.nth(0).check();await checks.nth(1).check();}
     } else assert.equal(await page.getByRole('checkbox').count(),0);
     if(scenario==='explicit read-only request')await page.getByText('Read-only request',{exact:true}).waitFor();
     await page.getByRole('button',{name:chosen===all?'Allow selected teacher access':'Allow read-only access'}).click();
     await page.waitForURL(callback+'?**');
     assert.deepEqual(posted.approvedScopes,chosen);assert.equal(posted.approved,true);
     console.log('PASS '+scenario);
     await page.goto('about:blank');
   }finally{await boundedClose(()=>ctx.close())}
 }
}finally{await boundedClose(()=>browser.close())}
process.exit(0);
