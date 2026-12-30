// Real React and Supabase SDK, disposable Chromium contexts, synthetic network only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {build} from 'vite';
import {createRequire} from 'node:module';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname,resolve,sep} from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH||'playwright-core');
const origin='https://neuroclass.pages.dev', auth='https://auth-fixture.invalid';
const callback=origin+'/auth/callback?desktop=1';
const event='neuroclass-desktop-oauth-code-v1';
const code='synthetic-desktop-code-123456';
process.env.VITE_SUPABASE_URL=auth;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='synthetic-public';
process.env.VITE_API_URL='https://backend-fixture.invalid';
const fixture=await mkdtemp(join(tmpdir(),'nc-desktop-oauth-build-'));
let browser;
try {
 await build({mode:'test',build:{outDir:fixture,emptyOutDir:false},logLevel:'error'}); console.log('LOCAL FIXTURE READY');

 browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
 for(const scenario of ['no-verifier','student','teacher','rejected','ordinary-callback']){
   console.log('START '+scenario); const context=await browser.newContext({serviceWorkers:'block'});
   let challenge='',starts=0, exchanges=0,authorizeResolve;const authorized=new Promise(r=>authorizeResolve=r);
   const uid='00000000-0000-4000-8000-000000000073', exp=Math.floor(Date.now()/1000)+3600;
   const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
   const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp,iat:exp-3600,role:'authenticated',aud:'authenticated'})+'.c3ludGhldGlj';
   const user={id:uid,email:'synthetic-desktop@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{provider:'google',providers:['google']},user_metadata:{},identities:[],created_at:'2026-11-01T00:00:00Z'};
   const role=scenario==='teacher'?'teacher':'student';
   await context.route('**/*',async r=>{
     const u=new URL(r.request().url()), method=r.request().method();
     if(u.origin===origin){
       // Serve the exact local candidate as the canonical origin without contacting production.
       const rel=u.pathname==='/'?'index.html':u.pathname.startsWith('/assets/')?u.pathname.slice(1):extname(u.pathname)?u.pathname.slice(1):'portal.html'; const file=resolve(fixture,rel); if(!file.startsWith(fixture+sep))return r.abort(); const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.json':'application/json','.ico':'image/x-icon'}[extname(file)]||'application/octet-stream'; let body;try{body=await readFile(file)}catch{return r.fulfill({status:404,body:'fixture file missing'});}
       return r.fulfill({status:200,contentType:mime,body});
     }
     if(u.origin!==auth)return r.abort();
     const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
     const reply=(json,status=200)=>r.fulfill({json,status,headers});
     if(method==='OPTIONS')return r.fulfill({status:204,headers});
     if(u.pathname==='/auth/v1/settings')return reply({external:{google:true}});
     if(u.pathname==='/auth/v1/authorize'){
       starts++;challenge=u.searchParams.get('code_challenge');
       assert.equal(u.searchParams.get('redirect_to'),origin+'/auth/callback');
       assert.equal(u.searchParams.get('provider'),'google');
       assert.equal(u.searchParams.get('code_challenge_method')?.toLowerCase(),'s256');
       assert.equal(u.searchParams.get('prompt'),'select_account');
       assert.equal(challenge.length,43);
       // Model the shell's fixed return navigation, not a public URL containing the code.
       await r.fulfill({status:204,headers:{}});authorizeResolve();return;
     }
     if(u.pathname==='/auth/v1/token'){
       exchanges++;
       const body=r.request().postDataJSON();
       if(!challenge||typeof body.code_verifier!=='string'||createHash('sha256').update(body.code_verifier).digest('base64url')!==challenge||body.auth_code!==code||scenario==='rejected'){
         return reply({code:'bad_code_verifier',msg:'Synthetic rejection'},400);
       }
       return reply({access_token:token,refresh_token:'synthetic-refresh',expires_in:3600,expires_at:exp,token_type:'bearer',user});
     }
     if(u.pathname==='/auth/v1/user')return reply(user);
     if(u.pathname==='/rest/v1/users')return reply([{role,role_chosen_at:'2026-01-01T00:00:00Z'}]);
     return reply([]);
   });
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>console.error('FIXTURE PAGE ERROR',e.message.slice(0,200)));page.on('console',m=>{if(m.type()==='error')console.error('FIXTURE CONSOLE ERROR',m.text().slice(0,180))});
   try {
     if(scenario==='ordinary-callback'){
       await page.goto(origin+'/auth/callback');
       assert.notEqual(await page.evaluate(()=>document.documentElement.dataset.neuroclassDesktopOAuth),'ready-v1');
       await page.evaluate(({event,code})=>window.dispatchEvent(new CustomEvent(event,{detail:code})),{event,code});
       assert.equal(exchanges,0);
     } else {
       if(scenario==='no-verifier'){await page.goto(callback,{waitUntil:'domcontentloaded',timeout:20000});console.log('DIRECT CALLBACK OPENED');}
       else {
         await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:20000});console.log('HOME LOADED');
         await page.getByRole('button',{name:'Sign in',exact:true}).first().click();console.log('SIGN IN MODAL');
         await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
         await Promise.race([authorized,new Promise((_,reject)=>setTimeout(()=>reject(new Error('SDK authorize request missing')),20000))]); await page.goto(callback,{waitUntil:'domcontentloaded',timeout:20000});console.log('CALLBACK LOADED');
         assert.equal(starts,1);
       }
       await page.waitForFunction(()=>document.documentElement.dataset.neuroclassDesktopOAuth==='ready-v1');console.log('RECEIVER READY');
       await page.evaluate(({event})=>window.dispatchEvent(new CustomEvent(event,{detail:'invalid'})),{event});
       assert.equal(await page.evaluate(()=>document.documentElement.dataset.neuroclassDesktopOAuth),'ready-v1');
       await page.evaluate(({event,code})=>{window.dispatchEvent(new CustomEvent(event,{detail:code}));window.dispatchEvent(new CustomEvent(event,{detail:code}));},{event,code});
       if(scenario==='student'||scenario==='teacher'){
         await page.waitForURL(origin+'/'+role+'**');
         assert.equal(exchanges,1);
       }else{
         await page.getByRole('heading',{name:/Sign-in didn.t finish/}).waitFor();
         assert.equal(new URL(page.url()).pathname,'/auth/callback');
         assert(exchanges<=1);
       }
     }
     console.log('PASS '+scenario);
   }catch(e){console.error('FAIL '+scenario,e.message);try{console.error('OBSERVED',await page.evaluate(()=>({url:location.href,ready:document.documentElement.dataset.neuroclassDesktopOAuth||null,title:document.title,body:document.body.innerText.slice(0,320),scripts:[...document.scripts].map(s=>s.src).filter(Boolean).length})));}catch{};throw e}finally{await context.close();}
 }
 console.log('Desktop callback browser regression passed. All network interactions mocked or local; no live sign-in performed.');
}finally{await browser?.close();}
