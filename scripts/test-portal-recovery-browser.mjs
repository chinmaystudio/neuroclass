import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH || 'playwright-core');
process.env.VITE_SUPABASE_URL='https://auth-fixture.invalid';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='synthetic-public';
process.env.VITE_API_URL='https://backend-fixture.invalid';
const server=await createServer({mode:'test',server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try {
  await server.listen();
  const base = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({channel:process.env.NC_PLAYWRIGHT_CHANNEL||'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const uid='00000000-0000-4000-8000-000000000031',exp=Math.floor(Date.now()/1000)+3600;
  const user={id:uid,email:'synthetic-role@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{provider:'google',providers:['google']},user_metadata:{full_name:'Synthetic Student'},identities:[],created_at:'2026-11-01T00:00:00Z'};
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const jwt=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp,iat:exp-3600,role:'authenticated',aud:'authenticated'})+'.c3ludGhldGlj';
  const session={access_token:jwt,refresh_token:'fixture-refresh',expires_in:3600,expires_at:exp,token_type:'bearer',user};
  await context.addInitScript(s=>localStorage.setItem('sb-auth-fixture-auth-token',JSON.stringify(s)),session);
  let profiles=0, restored=false, backendCalls=0;
  await context.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin===base)return r.continue();
    if(!['auth-fixture.invalid','backend-fixture.invalid'].includes(u.hostname))return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
    const reply=json=>r.fulfill({json,headers});
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(u.pathname==='/auth/v1/user')return reply(user);
    if(u.pathname==='/rest/v1/users'){
      profiles++;
      if(!restored)return r.fulfill({status:503,json:{code:'PGRST000',message:'synthetic profile read failure'},headers});
      return reply([{uid,role:'student',role_chosen_at:'2026-01-01T00:00:00Z',displayname:'Synthetic Student'}]);
    }
    if(u.hostname==='backend-fixture.invalid'){backendCalls++;return reply({tests:[],assignments:[],sessions:[]});}
    return reply([]);
  });
  const page=await context.newPage();
  await page.goto(base+'/teacher');
  await page.getByRole('heading',{name:'Classroom access unavailable'}).waitFor();
  assert(profiles>0);
  assert.equal(new URL(page.url()).pathname,'/teacher');
  assert.equal(await page.locator('[data-ui=app-shell]').count(),0);
  assert.equal(await page.locator('main').count(),1);
  await page.waitForFunction(()=>document.querySelector('meta[name="robots"]')?.content.includes('noindex'));
  assert.equal(backendCalls,0,'unknown role never entered a classroom portal');
  const retryResponse = page.waitForResponse(r=>r.url().includes('/rest/v1/users') && r.status()===503);
  await page.getByRole('button',{name:'Retry account lookup'}).click();
  await retryResponse;
  await page.getByRole('heading',{name:'Classroom access unavailable'}).waitFor();
  assert.equal(await page.locator('[data-ui=app-shell]').count(),0,'failed retry still denied access');
  assert.equal(backendCalls,0,'failed retry made no private backend requests');
  restored=true;
  await page.getByRole('button',{name:'Retry account lookup'}).click();
  await page.waitForURL(base+'/student**');
  await page.locator('[data-ui=app-shell]').waitFor();
  assert.equal(await page.locator('main').count(),1);
  assert.equal(await page.locator('[data-ui=sidebar][aria-label="Teacher navigation"]').count(),0);
  console.log('Role lookup failures leave the portal inaccessible and offer retry; confirmed student role routes only to student portal.');
  await context.close();
} finally {if(browser)await browser.close();await server.close();}
