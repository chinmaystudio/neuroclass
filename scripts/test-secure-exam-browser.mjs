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
      const testId='04000000-0000-4000-8000-000000000000';
      const attemptId=mode==='save'?'03000000-0000-4000-8000-000000000000':'attempt-'+mode;
      const started=Date.now(), expires=started+(mode==='timeout'?4000:180000);
      const fullscreen=['fullscreen','warn','auto','auto-offline'].includes(mode);
      let running=!fullscreen;
      function state(){
        const status=a.terminal?'evaluated':running?'in_progress':'calibrating';
        return {...(mode==='forward'?{forward:{position:a.pos||0,total:2,previousAnswered:a.pos||0}}:{}),attempt:{id:attemptId,status,attemptNumber:1,startedAt:new Date(started).toISOString(),expiresAt:running?new Date(expires).toISOString():null,identityStatus:'not_required',consentAt:null,warningCount:0},serverTime:new Date().toISOString(),test:{id:testId,title:'QA fixture',durationMinutes:3,totalMarks:1,examMode:'standard',allowBackNavigation:mode!=='forward',security:{...DEFAULT_SECURITY,fullscreenExitPolicy:mode.startsWith('auto')?'auto_submit':mode==='warn'?'flag':'pause',requireFullscreen:fullscreen}},questions:running?[{id:a.pos?'q2':'q',type:'short_answer',prompt:a.pos?'Final prompt':'Type a response',marks:1,negativeMarks:0,options:[]}]:[],answers:{}};
      }
      if(mode==='timeout')a.offline=true;
      api.post=async(path,body)=>{
        if(path==='tests/'+testId+'/attempts')return state();
        if(path.endsWith('/advance')){a.pos=1;return state();}
        if(path.endsWith('/begin')){a.beginPayload=body;running=true;return state();}
        if(path.endsWith('/heartbeat')){if(a.offline)throw new ApiRequestError('Fixture network error',0);return {status:state().attempt.status,serverTime:new Date().toISOString(),expiresAt:state().attempt.expiresAt,identityStatus:'not_required'};}
        if(path.endsWith('/events') && mode.startsWith('auto') && body.events.some(e=>e.type==='fullscreen_exit')){
          const event=body.events.find(e=>e.type==='fullscreen_exit');
          (a.exits??=[]).push(event.eventKey);
          if(a.offline)throw new ApiRequestError('Fixture network error',0);
          a.terminal=true;
          return {status:'auto_submitted',submissionSource:'fullscreen_exit',receipt:{attemptId,id:'exit-receipt',submittedAt:new Date().toISOString(),revisions:{q:a.revision}}};
        }
        if(path.endsWith('/submit')){a.submitCalls++;if(a.offline)throw new ApiRequestError('Fixture network error',0);a.terminal=true;return {status:'evaluated',resultsReleased:false,receipt:{attemptId,id:'receipt',submittedAt:new Date().toISOString(),revisions:{q:a.revision}}};}
        return {};
      };
      api.put=async(path,body)=>{if(a.failSave||a.offline)throw new ApiRequestError('Fixture network error',0);a.revision=body.revision;return {saved:true,revision:body.revision};};
      api.get=async()=>{if(a.offline)throw new ApiRequestError('Fixture network error',0);return state();};
      (ReactDOM.createRoot??ReactDOM.default.createRoot)(root).render(React.default.createElement(SecureExam,{testId,onExit:()=>{}}));
    },mode);
    return page;
  }
  const checkDesktop = async (page, expectedComplete) => {
    if (!process.env.NC_DESKTOP_GUARD) return;
    const {validateMarker}=createRequire(import.meta.url)(process.env.NC_DESKTOP_GUARD);
    const state=await page.evaluate(()=>{
      const d=document.documentElement.dataset;
      return {version:d.neuroclassExamGuard,testId:d.neuroclassExamTest,attemptId:d.neuroclassExamAttempt,
        phase:d.neuroclassExamPhase,status:d.neuroclassExamStatus,receiptConfirmed:d.neuroclassExamReceiptConfirmed==='true',
        blockClipboard:d.neuroclassExamBlockClipboard==='true'};
    });
    // This URL is parsed locally by the policy module. It is never opened.
    assert.equal(validateMarker('https://neuroclass.pages.dev/student/exam/'+state.testId,state)?.complete,expectedComplete);
  };
  const teacher=await context.newPage();
  await teacher.goto(base+'/exam-fixture');
  await teacher.evaluate(async()=>{
    const React=await import('/node_modules/.vite/deps/react.js');
    const ReactDOM=await import('/node_modules/.vite/deps/react-dom_client.js');
    const {TestEditor}=await import('/frontend/features/tests/TestEditor.tsx');
    const {FeedbackProvider}=await import('/frontend/components/ui/Overlay.tsx');
    const {api}=await import('/frontend/features/lms/api.ts');
    const root=document.createElement('div');document.body.append(root);
    const detail={id:'t',title:'Exam fixture',durationMinutes:15,examMode:'standard',questions:[],
      security:{requireFullscreen:true,requireCamera:false,requireIdentityVerification:false,liveProctoring:false}};
    api.get=async()=>detail;
    api.patch=async(_,payload)=>{window.savedPolicy=payload.security;Object.assign(detail,payload);return detail;};
    const el=React.default.createElement;
    (ReactDOM.createRoot??ReactDOM.default.createRoot)(root).render(
      el(FeedbackProvider,null,el(TestEditor,{classroomId:'test',testId:'t',onClose:()=>{}})));
  });
  await teacher.getByRole('button',{name:/Security & proctoring/}).click({timeout:15000});
  const policy=teacher.getByRole('combobox',{name:'When a student exits full screen'});
  assert.equal(await policy.inputValue({timeout:5000}),'flag');
  await policy.selectOption('auto_submit');
  await teacher.getByRole('button',{name:'Save & continue'}).click({timeout:5000});
  await teacher.waitForFunction(()=>window.savedPolicy?.fullscreenExitPolicy==='auto_submit',undefined,{timeout:5000});
  assert.equal(await teacher.evaluate(()=>window.savedPolicy.liveProctoring),false);
  await teacher.close();
  console.log('PASS teacher can choose automatic submission without enabling camera monitoring');
  const forward=await fixture('forward');
  await forward.getByRole('heading',{name:'Type a response'}).waitFor();
  await forward.getByRole('button',{name:'Next',exact:true}).click();
  await forward.getByRole('heading',{name:'Final prompt'}).waitFor();
  assert.equal(await forward.getByRole('button',{name:'Previous'}).isDisabled(),true);
  assert.equal(await forward.getByRole('heading',{name:'Type a response'}).count(),0);
  await forward.close();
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
  for (const mode of ['warn','auto','auto-offline']) {
    const page=await fixture(mode);
    await page.getByRole('button',{name:'Continue'}).click();
    await page.getByRole('button',{name:'Enter full screen & start'}).click();
    await page.getByRole('heading',{name:'Type a response'}).waitFor();
    await page.waitForFunction(()=>document.documentElement.dataset.neuroclassExamFullscreen==='true');
    await page.getByRole('textbox',{name:'Your answer'}).fill('final edit');
    if(mode==='auto-offline') await page.evaluate(()=>{window.fixture.offline=true;});
    await page.evaluate(()=>document.exitFullscreen());
    if(mode==='warn'){
      await page.getByRole('button',{name:'Return to full screen',exact:true}).waitFor();
      assert.equal(await page.getByRole('textbox',{name:'Your answer'}).isEditable(),true);
      assert.equal(await page.evaluate(()=>window.fixture.terminal),false);
    } else {
      if(mode==='auto-offline'){
        await page.getByRole('heading',{name:/Waiting for automatic submission/}).waitFor();
        assert.equal(await page.getByRole('textbox').count(),0);
        assert.equal(await page.evaluate(()=>window.fixture.terminal),false);
        await page.evaluate(()=>{window.fixture.offline=false; window.dispatchEvent(new Event('online'));});
      }
      await page.getByRole('heading',{name:'Exam submitted'}).waitFor();
      await page.getByText('exit-receipt').waitFor();
      const a=await page.evaluate(()=>window.fixture);
      assert.equal(a.revision,1);
      assert.equal(new Set(a.exits).size,1);
      assert.equal(a.submitCalls,0);
      if(mode==='auto-offline')assert.ok(a.exits.length>=2);
    }
    await page.close();
  }
  console.log('PASS warning, pause, automatic fullscreen submission, final save and offline retry');
  const save=await fixture('save');
  await save.getByRole('textbox',{name:'Your answer'}).waitFor();
  await save.waitForFunction(()=>document.documentElement.dataset.neuroclassExamPhase==='exam');
  await checkDesktop(save,false);
  const recovery=await save.evaluate(async()=>{
    const { retryStorage, expireRetryBuffers }=await import('/frontend/features/exam/retryStorage.ts');
    const a=retryStorage('trial','owner.0');
    a.write('draft');
    const ok=a.read()==='draft' && retryStorage('trial','owner.1').read()===null && retryStorage('other','owner.0').read()===null;
    const key='neuroclass:exam-queue:v2:trial:owner.0';
    localStorage.setItem(key,JSON.stringify({until:Date.now()-1,payload:'draft'}));
    expireRetryBuffers();
    return ok && a.read()===null && localStorage.getItem(key)===null;
  });
  assert.equal(recovery,true);
  const guards=await save.evaluate(()=>{
    const input=document.querySelector('input[aria-label="Your answer"]'),heading=document.querySelector('main h2');
    const stopped=(el,kind)=>!el.dispatchEvent(new Event(kind,{bubbles:true,cancelable:true}));
    return [stopped(heading,'copy'), ...['copy','cut','paste','drop'].map(kind=>stopped(input,kind))];
  });
  assert.deepEqual(guards,[true,true,true,true,true]);
  await save.getByRole('textbox',{name:'Your answer'}).fill('survives outage');
  await save.getByRole('button',{name:'Submit',exact:true}).click();
  await save.getByRole('button',{name:'Submit now'}).click();
  await save.getByText('Some answers have not been confirmed by the server.',{exact:false}).waitFor();
  assert.equal(await save.evaluate(()=>window.fixture.submitCalls),0);
  assert.match(await save.evaluate(()=>localStorage.getItem('neuroclass:exam-queue:03000000-0000-4000-8000-000000000000')),/survives outage/);
  await save.evaluate(()=>{window.fixture.failSave=false;});
  await save.getByRole('button',{name:'Submit',exact:true}).click();
  await save.getByRole('button',{name:'Submit now'}).click();
  await save.getByRole('heading',{name:'Exam submitted'}).waitFor();
  assert.equal(await save.evaluate(()=>window.fixture.submitCalls),1);
  await save.waitForFunction(()=>document.documentElement.dataset.neuroclassExamReceiptConfirmed==='true');
  assert.equal(await save.evaluate(()=>document.documentElement.dataset.neuroclassExamPhase),'done');
  assert.equal(await save.evaluate(()=>localStorage.getItem('neuroclass:exam-queue:03000000-0000-4000-8000-000000000000')),null);
  await checkDesktop(save,true);
  await save.close();
  const timeout=await fixture('timeout');
  await timeout.getByRole('heading',{name:'Time is up. Waiting for server confirmation.'}).waitFor({timeout:15000});
  assert.equal(await timeout.getByRole('heading',{name:'Exam submitted'}).count(),0);
  await timeout.evaluate(()=>{window.fixture.offline=false;});
  await timeout.getByRole('button',{name:'Retry confirmation now'}).click();
  await timeout.getByRole('heading',{name:'Exam submitted'}).waitFor();
  await timeout.close();
  console.log('PASS Chromium exam checks: forward navigation, clipboard policy, retry isolation and expiry, fullscreen, autosave, offline timeout, receipt'+(process.env.NC_DESKTOP_GUARD?', desktop marker':''));
} finally {if(browser)await browser.close();await server.close();}
