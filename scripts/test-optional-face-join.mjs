import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const {chromium}=createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH || 'playwright-core');
process.env.VITE_SUPABASE_URL='https://auth-fixture.invalid';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='test-public';
process.env.VITE_API_URL='https://backend-fixture.invalid';
const server=await createServer({mode:'test',cacheDir:await mkdtemp(join(tmpdir(),'nc-join-')),server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try{
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
  const user={id:'00000000-0000-4000-8000-000000000021',email:'synthetic@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email',providers:['email']},user_metadata:{full_name:'Synthetic Student',role:'student'},identities:[],created_at:'2026-11-01T00:00:00Z'};
  const exp=Math.floor(Date.now()/1000)+3600, enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const session={access_token:enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:user.id,exp,iat:exp-3600,role:'authenticated',aud:'authenticated'})+'.c3ludGhldGlj',token_type:'bearer',expires_in:3600,expires_at:exp,refresh_token:'fixture-refresh',user};
  let requests=0, faceRequests=0, payload;
  const ctx=await browser.newContext();
  await ctx.addInitScript(({session,base})=>{
    if(location.origin!==base)return;
    localStorage.setItem('sb-auth-fixture-auth-token',JSON.stringify(session));
    window.__cameraRequests=0;
    if(navigator.mediaDevices) navigator.mediaDevices.getUserMedia=async()=>{window.__cameraRequests++;throw Error('Camera forbidden in this synthetic fixture');};
  },{session,base});
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===base)return route.continue();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PUT,OPTIONS'};
    if(!['auth-fixture.invalid','backend-fixture.invalid'].includes(url.hostname))return route.abort();
    const reply=json=>route.fulfill({json,headers});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.pathname==='/auth/v1/user')return reply(user);
    if(url.pathname==='/rest/v1/users')return reply([{role:'student',role_chosen_at:'2026-01-01T00:00:00Z',uid:user.id,email:user.email,displayname:'Synthetic Student'}]);
    if(url.pathname==='/rest/v1/rpc/nc_join_classroom'){
      requests++;payload=req.postDataJSON();
      return reply([{student_id:'11111111-1111-4111-8111-111111111111',classroom_id:'22222222-2222-4222-8222-222222222222'}]);
    }
    if(/face|biometric|identity/.test(url.pathname))faceRequests++;
    if(url.pathname.includes('/tests'))return reply({tests:[]});
    return reply([]);
  });
  const page=await ctx.newPage();page.setDefaultTimeout(25000);
  await page.goto(base+'/student');
  await page.getByRole('button',{name:'Join a class',exact:true}).click();
  const wizard=page.locator('div').filter({has:page.getByRole('heading',{name:'Join Classroom',exact:true})}).filter({has:page.getByRole('button',{name:'Next Step',exact:false})}).last();
  await wizard.locator('input').first().fill('QA1234');
  await wizard.getByRole('button',{name:'Next Step',exact:false}).click();
  await page.getByRole('button',{name:'Join without Face ID',exact:true}).waitFor();
  await page.getByRole('button',{name:'Join without Face ID',exact:true}).click();
  await page.getByText('A valid class code, name and roll number are required.',{exact:true}).waitFor();
  assert.equal(requests,0);
  const roll=page.locator('input').filter({visible:true});
  assert.equal(await roll.count(),3);
  await roll.nth(1).fill('QA-001');
  await page.getByRole('button',{name:'Join without Face ID',exact:true}).click();
  await page.getByRole('heading',{name:'Join Classroom',exact:true}).waitFor({state:'hidden'});
  assert.equal(requests,1);
  assert.deepEqual(payload,{p_code:'QA1234',p_name:'Synthetic Student',p_roll_number:'QA-001',p_phone:null});
  assert.equal(faceRequests,0);
  assert.equal(await page.evaluate(()=>window.__cameraRequests),0);
  console.log('PASS required fields; PASS no-Face-ID classroom join; PASS zero camera requests; PASS zero face upload');
  await ctx.close();
}finally{if(browser)await browser.close();await server.close();}