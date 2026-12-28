import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH || 'playwright-core');
process.env.VITE_SUPABASE_URL='https://auth-fixture.invalid';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='synthetic-public';
process.env.VITE_API_URL='https://backend-fixture.invalid';
const server = await createServer({mode:'test',server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try {
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({channel:process.env.NC_PLAYWRIGHT_CHANNEL||'chrome',headless:true});
  const context=await browser.newContext();
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==base)return route.abort();
    if(url.pathname==='/exam-fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Exam fixture</title>'});
    return route.continue();
  });
  async function fixture(mode) {
    const page=await context.newPage();
    await page.goto(base+'/exam-fixture');
    await page.evaluate(async(mode)=>{
      const React=await import('/node_modules/.vite/deps/react.js');
      const ReactDOM=await import('/node_modules/.vite/deps/react-dom_client.js');
      const {SecureExam}=await import('/frontend/features/exam/SecureExam.tsx');
      const {api,ApiRequestError}=await import('/frontend/features/lms/api.ts');
      const {DEFAULT_SECURITY}=await import('/frontend/features/lms/types.ts');
      const root=document.createElement('div');document.body.append(root);
      const a=window.fixture={offline:false,failSave:mode==='save',submitCalls:0,beginPayload:null,terminal:false,revision:0};
      const started=Date.now(), expires=started+(mode==='timeout'?4000:180000);
      let running=mode!=='fullscreen';
      function state(){
        const status=a.terminal?'evaluated':running?'in_progress':'calibrating';
        return {attempt:{id:'attempt-'+mode,status,attemptNumber:1,startedAt:new Date(started).toISOString(),expiresAt:running?new Date(expires).toISOString():null,identityStatus:'not_required',consentAt:null,warningCount:0},serverTime:new Date().toISOString(),test:{id:'test',title:'QA fixture',durationMinutes:3,totalMarks:1,examMode:'standard',allowBackNavigation:true,security:{...DEFAULT_SECURITY,requireFullscreen:mode==='fullscreen'}},questions:running?[{id:'q',type:'short_answer',prompt:'Type a response',marks:1,negativeMarks:0,options:[]}]:[],answers:{}};
      }
      if(mode==='timeout')a.offline=true;
      api.post=async(path,body)=>{
        if(path==='tests/test/attempts')return state();
        if(path.endsWith('/begin')){a.beginPayload=body;running=true;return state();}
        if(path.endsWith('/heartbeat')){if(a.offline)throw new ApiRequestError('Fixture network error',0);return {status:state().attempt.status,serverTime:new Date().toISOString(),expiresAt:state().attempt.expiresAt,identityStatus:'not_required'};}
        if(path.endsWith('/submit')){a.submitCalls++;if(a.offline)throw new ApiRequestError('Fixture network error',0);a.terminal=true;return {status:'evaluated',resultsReleased:false};}
        return {};
      };
      api.put=async(path,body)=>{if(a.failSave||a.offline)throw new ApiRequestError('Fixture network error',0);a.revision=body.revision;return {saved:true,revision:body.revision};};
      api.get=async()=>{if(a.offline)throw new ApiRequestError('Fixture network error',0);return state();};
      (ReactDOM.createRoot??ReactDOM.default.createRoot)(root).render(React.default.createElement(SecureExam,{testId:'test',onExit:()=>{}}));
    },mode);
    return page;
  }
  const fs=await fixture('fullscreen');
  await fs.getByRole('button',{name:'Continue'}).click();
  await fs.getByRole('button',{name:'Enter full screen & start'}).click();
  await fs.getByRole('heading',{name:'Type a response'}).waitFor();
  assert.deepEqual(await fs.evaluate(()=>window.fixture.beginPayload),{fullscreen:true,visible:true});
  await fs.evaluate(()=>document.exitFullscreen());
  await fs.getByRole('heading',{name:'Return to full screen'}).waitFor();
  await fs.getByRole('button',{name:'Back to full screen'}).click();
  await fs.getByRole('heading',{name:'Return to full screen'}).waitFor({state:'hidden'});
  await fs.close();
  const save=await fixture('save');
  await save.getByRole('textbox',{name:'Your answer'}).fill('survives outage');
  await save.getByRole('button',{name:'Submit',exact:true}).click();
  await save.getByRole('button',{name:'Submit now'}).click();
  await save.getByText('Some answers have not been confirmed by the server.',{exact:false}).waitFor();
  assert.equal(await save.evaluate(()=>window.fixture.submitCalls),0);
  assert.match(await save.evaluate(()=>localStorage.getItem('neuroclass:exam-queue:attempt-save')),/survives outage/);
  await save.evaluate(()=>{window.fixture.failSave=false;});
  await save.getByRole('button',{name:'Submit',exact:true}).click();
  await save.getByRole('button',{name:'Submit now'}).click();
  await save.getByRole('heading',{name:'Exam submitted'}).waitFor();
  assert.equal(await save.evaluate(()=>window.fixture.submitCalls),1);
  assert.equal(await save.evaluate(()=>localStorage.getItem('neuroclass:exam-queue:attempt-save')),null);
  await save.close();
  const timeout=await fixture('timeout');
  await timeout.getByRole('heading',{name:'Time is up. Waiting for server confirmation.'}).waitFor({timeout:15000});
  assert.equal(await timeout.getByRole('heading',{name:'Exam submitted'}).count(),0);
  await timeout.evaluate(()=>{window.fixture.offline=false;});
  await timeout.getByRole('button',{name:'Retry confirmation now'}).click();
  await timeout.getByRole('heading',{name:'Exam submitted'}).waitFor();
  await timeout.close();
  console.log('PASS real Chromium exam checks: fullscreen handoff and resume, failed autosave blocks submission, offline timeout stays unconfirmed until server acknowledgement');
} finally {if(browser)await browser.close();await server.close();}
