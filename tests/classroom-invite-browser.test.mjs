// Browser qualification: isolated synthetic accounts and network, no production DB.
import assert from 'node:assert/strict';
import { build } from 'vite';
import { chromium } from 'playwright-core';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, resolve, sep } from 'node:path';
const origin='https://neuroclass.pages.dev', auth='https://auth-fixture.invalid';
process.env.VITE_SUPABASE_URL=auth;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='synthetic-public';
process.env.VITE_API_URL='https://backend-fixture.invalid';
const fixture=process.env.NC_INVITE_TEST_FIXTURE || await mkdtemp(join(tmpdir(),'nc-classroom-invite-'));
if(!process.env.NC_INVITE_TEST_FIXTURE)await build({mode:'test',build:{outDir:fixture,emptyOutDir:false},logLevel:'error'});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const uid='00000000-0000-4000-8000-000000000073', cid='00000000-0000-4000-8000-000000000074', exp=Math.floor(Date.now()/1000)+3600;
const classroom={id:cid,name:'Synthetic QA Classroom',code:'QA1234',user_id:uid,status:'Active'};
const other={...classroom,id:'00000000-0000-4000-8000-000000000075',name:'Other QA Classroom',code:'QA5678'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp,iat:exp-3600,role:'authenticated',aud:'authenticated'})+'.c3ludGhldGlj';
const user={id:uid,email:'synthetic@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{full_name:'Synthetic QA'},identities:[],created_at:'2026-11-01T00:00:00Z'};
const session={access_token:token,refresh_token:'synthetic-refresh',expires_at:exp,expires_in:3600,token_type:'bearer',user};
const url=origin+'/student/invite#join=QA1234';
let rpc=0, faceUploads=0;
try{
  for(const scenario of ['signed-out','invalid','student','teacher','share','email-sign-in','callback-resume','enrollment','enrollment-face-failure']){
    rpc=0; faceUploads=0;
    const ctx=await browser.newContext({serviceWorkers:'block'});
    if(scenario==='enrollment-face-failure') await ctx.grantPermissions(['camera'],{origin});
    try{
      const role=scenario==='teacher'||scenario==='share'?'teacher':'student';
      if(['student','teacher','share','callback-resume','enrollment','enrollment-face-failure'].includes(scenario)) await ctx.addInitScript(({session,scenario})=>{
        localStorage.setItem('sb-auth-fixture-auth-token',JSON.stringify(session));
        if(scenario==='callback-resume')sessionStorage.setItem('nc-classroom-invite',JSON.stringify({code:'QA1234',expires:Date.now()+600000}));
      },{session,scenario});
      await ctx.route('**/*',async r=>{
        const u=new URL(r.request().url()), method=r.request().method();
        if(u.origin===origin){
          const rel=u.pathname==='/'?'index.html':u.pathname.startsWith('/assets/')?u.pathname.slice(1):extname(u.pathname)?u.pathname.slice(1):'portal.html';const file=resolve(fixture,rel);
          if(!file.startsWith(fixture+sep))return r.abort();
          const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml'}[extname(file)]||'application/octet-stream';
          try{return await r.fulfill({status:200,contentType:mime,body:await readFile(file)})}catch{return r.fulfill({status:404,body:'missing'})}
        }
        if(u.origin==='https://backend-fixture.invalid' && u.pathname==='/api/students/face-registration') {
          assert.equal(scenario,'enrollment-face-failure');
          const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'};
          if(method==='OPTIONS') return r.fulfill({status:204,headers});
          assert.equal(method,'POST');
          faceUploads++;
          return r.fulfill({status:503,json:{error:'Synthetic registration failure'},headers});
        }
        if(u.origin!==auth)return r.abort();
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
        const reply=(json,status=200)=>r.fulfill({json,status,headers});
        if(method==='OPTIONS')return r.fulfill({status:204,headers});
        if(u.pathname==='/auth/v1/user')return reply(user);
        if(u.pathname==='/auth/v1/token')return reply(session);
        if(u.pathname==='/rest/v1/users')return reply([{role,role_chosen_at:'2026-01-01T00:00:00Z'}]);
        if(u.pathname==='/rest/v1/classrooms')return reply(u.searchParams.has('id')?[classroom]:[classroom,other]);
        if(u.pathname.includes('nc_join_classroom')){assert(['enrollment','enrollment-face-failure'].includes(scenario));assert.equal(r.request().postDataJSON().p_code,'QA1234');rpc++;return reply([{student_id:uid,classroom_id:cid}]);}
        return reply([]);
      });
      const page=await ctx.newPage();page.setDefaultTimeout(25000);
      await page.goto(scenario==='share'?origin+'/teacher/classrooms':scenario==='invalid'?origin+'/student/invite#join=BAD':scenario==='callback-resume'?origin+'/auth/callback':url,{waitUntil:'domcontentloaded'});
      if(scenario==='signed-out'){await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();assert.equal(await page.locator('#classroom-join-code').count(),0);}
      if(scenario==='invalid'){await page.getByText('This invitation link is invalid.',{exact:false}).waitFor();}
      if(scenario==='teacher'){await page.getByText('This invitation is for students.',{exact:false}).waitFor();assert.equal(await page.locator('#classroom-join-code').count(),0);}
      if(scenario==='student'||scenario==='callback-resume'){await page.locator('#classroom-join-code').waitFor();assert.equal(await page.locator('#classroom-join-code').inputValue(),'QA1234');assert.equal(new URL(page.url()).hash,'#join=QA1234');}
      if(scenario==='email-sign-in'){
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.locator('input[type=email]').fill('synthetic@example.invalid');
        await page.locator('input[type=password]').fill('synthetic-password');
        await page.getByRole('button',{name:'Sign in',exact:true}).last().click();
        await page.locator('#classroom-join-code').waitFor();assert.equal(await page.locator('#classroom-join-code').inputValue(),'QA1234');
      }
      if(scenario==='share'){
        const b=page.getByRole('button',{name:'Share invite for Synthetic QA Classroom'});
        await b.waitFor();await page.evaluate(()=>Object.defineProperty(navigator,'share',{value:undefined,configurable:true}));await b.click();
        assert.equal(await page.getByRole('textbox',{name:'Classroom invitation link'}).inputValue(),url);
        await page.keyboard.press('Escape');
        await page.getByRole('button',{name:'Share invite for Other QA Classroom'}).click();
        assert.equal(await page.getByRole('textbox',{name:'Classroom invitation link'}).inputValue(),origin+'/student/invite#join=QA5678');
        await page.keyboard.press('Escape');
        await page.getByRole('button',{name:'Synthetic QA Classroom',exact:true}).click();
        await page.getByRole('button',{name:'Copy class code',exact:true}).first().waitFor();
        await page.getByRole('button',{name:'Share invite for Synthetic QA Classroom'}).click();
        assert.equal(await page.getByRole('textbox',{name:'Classroom invitation link'}).inputValue(),url);
      }
      assert.equal(rpc,0,'Opening/sharing invitations must not enroll anyone automatically');
      if(scenario==='enrollment'){
        await page.locator('#classroom-join-code').waitFor();
        await page.getByRole('button',{name:'Next Step'}).click(); await page.locator('#classroom-join-code').waitFor({state:'detached'}); await page.getByText('Roll Number / Student ID',{exact:true}).waitFor();
        const fields=page.locator('input[type=text]');await fields.first().fill('Synthetic QA');await fields.nth(1).fill('QA-1');
        await page.getByRole('button',{name:'Join without Face ID'}).click();await page.waitForURL('**/student/classes');assert.equal(rpc,1);
      }
      if(scenario==='enrollment-face-failure'){
        await page.locator('#classroom-join-code').waitFor();
        await page.getByRole('button',{name:'Next Step'}).click();
        await page.locator('#classroom-join-code').waitFor({state:'detached'});
        await page.getByText('Roll Number / Student ID',{exact:true}).waitFor();
        const fields=page.locator('input[type=text]'); await fields.first().fill('Synthetic QA'); await fields.nth(1).fill('QA-1');
        await page.getByRole('button',{name:'Set up Face ID'}).click();
        await page.getByRole('button',{name:'Enable Camera'}).click();
        await page.waitForFunction(()=>document.querySelector('video')?.readyState >= 2);
        for(let i=0;i<5;i++) await page.getByRole('button',{name:/Capture Sample/}).click();
        await page.getByRole('button',{name:'Save Face ID & Join'}).click();
        await page.getByText('Classroom joined successfully.',{exact:true}).waitFor();
        assert.equal(rpc,1); assert.equal(faceUploads,1);
        await page.getByRole('button',{name:'Continue to classroom'}).click();
        await page.waitForURL('**/student/classes');
        assert.equal(rpc,1,'optional face failure must not enroll twice');
      }
      await page.goto('about:blank',{waitUntil:'domcontentloaded',timeout:5000}); console.log('PASS '+scenario);
    }finally{let timer; await Promise.race([ctx.close(),new Promise(resolve=>{timer=setTimeout(()=>{console.warn('Disposable context close timed out');resolve()},5000)})]);clearTimeout(timer)}
  }
}finally{let timer; await Promise.race([browser.close(),new Promise(resolve=>{timer=setTimeout(()=>{console.warn('Disposable browser close timed out');resolve()},5000)})]);clearTimeout(timer)}
process.exit(0);
