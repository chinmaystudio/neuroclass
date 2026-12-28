// A disposable desktop Chrome profile, real local React + Supabase SDK, synthetic OAuth server.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdtemp} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createServer} from 'vite';
const {chromium}=createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH || 'playwright-core');
process.env.VITE_SUPABASE_URL='https://auth-fixture.invalid';process.env.VITE_SUPABASE_PUBLISHABLE_KEY='test-public';process.env.VITE_API_URL='https://backend-fixture.invalid';
const server=await createServer({mode:'test',cacheDir:await mkdtemp(join(tmpdir(),'nc-auth-test-')),server:{host:'127.0.0.1',port:0},logLevel:'error'});let browser;
try{
 await server.listen();const base='http://127.0.0.1:'+server.httpServer.address().port;browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
 for(const kind of ['disabled','signup','cancelled','first','retry','existing']){
  const ctx=await browser.newContext();const role=kind==='existing'?'teacher':'student';let starts=0,exchange=0,choices=0,profiles=0;
  const uid='00000000-0000-4000-8000-000000000030',exp=Math.floor(Date.now()/1000)+3600;
  const user={id:uid,email:'synthetic@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'google',providers:['google']},user_metadata:{},identities:[],created_at:'2026-11-01T00:00:00Z'};
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const jwt=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp,iat:exp-3600,role:'authenticated',aud:'authenticated'})+'.c3ludGhldGlj';
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin===base)return r.continue();if(u.hostname!=='auth-fixture.invalid')return r.abort();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};const reply=json=>r.fulfill({json,headers});
   if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
   if(u.pathname==='/auth/v1/settings')return reply({external:{google:kind!=='disabled'}});
   if(u.pathname==='/auth/v1/authorize'){starts++;assert.equal(u.searchParams.get('provider'),'google');assert.equal(u.searchParams.get('redirect_to'),base+'/auth/callback');assert(u.searchParams.get('code_challenge'));assert.equal(u.searchParams.get('code_challenge_method')?.toLowerCase(),'s256');return r.fulfill({status:302,headers:{location:base+'/auth/callback?code=fixture-code'}});}
   if(u.pathname==='/auth/v1/token'){exchange++;assert(r.request().postDataJSON().code_verifier);return reply({access_token:jwt,refresh_token:'fixture-refresh',expires_in:3600,expires_at:exp,token_type:'bearer',user});}
   if(u.pathname==='/auth/v1/user')return reply(user);
   if(u.pathname==='/rest/v1/users'){profiles++;if(kind==='retry' && profiles===1)return r.fulfill({status:400,headers,json:{code:'42703',message:'synthetic profile read failure'}});return reply([{role,role_chosen_at:kind==='first'?null:'2026-01-01T00:00:00Z'}]);}
   if(u.pathname==='/rest/v1/rpc/nc_choose_role'){choices++;assert.equal(r.request().postDataJSON().p_role,'student');return reply('student');}
   return reply([]);
  });
  const page=await ctx.newPage();page.setDefaultTimeout(30000);
  try {
    if(kind==='cancelled'){await page.goto(base+'/auth/callback?error=access_denied');await page.getByText('Google sign-in was cancelled',{exact:false}).waitFor();}
    else{
      await page.goto(base);
      if(kind==='signup'){await page.getByRole('button',{name:'Create an account',exact:true}).first().click();await page.getByRole('button',{name:/a student/i}).last().click();const g=page.getByRole('button',{name:'Sign up with Google',exact:true});assert(await g.isDisabled());await page.getByRole('checkbox').check();assert(await g.isEnabled());}
      else{await page.getByRole('button',{name:'Sign in',exact:true}).first().click();await page.evaluate(()=>localStorage.setItem('nc-pending-role','teacher'));await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
        if(kind==='disabled'){await page.getByText('Google sign-in is not enabled',{exact:false}).waitFor();assert.equal(starts,0);assert.equal(new URL(page.url()).origin,base);}
        else{if(kind==='retry'){await page.getByRole('button',{name:'Retry account lookup'}).click();}if(kind==='first'){await page.getByText('How will you use NeuroClass?',{exact:true}).waitFor();const pick=page.getByRole('button',{name:/a student/i});assert(await pick.isDisabled());assert.equal(choices,0);await page.getByRole('checkbox').check();await pick.click();}await page.waitForURL(base+'/'+role+'**');assert.equal(starts,1);assert.equal(exchange,1);assert.equal(choices,kind==='first'?1:0);}
      }
    }
    console.log('PASS '+kind);
  }catch(e){console.error('FAIL '+kind+' on '+new URL(page.url()).pathname);throw e;}finally{await ctx.close();}
 }
}finally{if(browser)await browser.close();await server.close();}
