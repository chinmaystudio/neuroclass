import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH || 'playwright-core');
process.env.VITE_SUPABASE_URL='https://auth-fixture.invalid';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='synthetic-public';
process.env.VITE_API_URL='https://backend-fixture.invalid';
const server = await createServer({ mode:'test', server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error' });
let browser;
try {
  await server.listen();
  const base = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({channel:process.env.NC_PLAYWRIGHT_CHANNEL || 'chrome',headless:process.env.NC_LOCAL_RUNNER_VISIBLE!=='1'});
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  let prohibitedRequests = 0;
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || url.pathname === '/private-secret') { prohibitedRequests++; return route.abort(); }
    if (url.pathname === '/local-test-harness') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local compiler fixture</title>'});
    return route.continue();
  });
  page.on('console', msg => { if(msg.type()==='error') console.warn('BROWSER',msg.text().slice(0,350)); });
  page.on('pageerror', e => console.warn('PAGE',e.message));
  await page.goto(base+'/local-test-harness');
  const h = async (language,source,stdin='',mode='custom',cases=[]) => page.evaluate(async ({language,source,stdin,mode,cases})=>{
    const {runLocalPreview}=await import('/frontend/features/coding/localRunner.ts');
    return runLocalPreview(language,source,mode,stdin,cases);
  },{language,source,stdin,mode,cases});
  const check = async (name, language, source, expectedStatus, expectedOutput, input='') => {
    const r=await h(language,source,input);assert.equal(r.run.status,expectedStatus,JSON.stringify(r));
    if(expectedOutput!==undefined)assert.equal(r.run.stdout,expectedOutput,JSON.stringify(r));
    assert.equal(await page.locator('iframe').count(),0);
    console.log('PASS '+name);
  };
  await check('JS stdin', 'javascript', "const xs=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(xs[0]+xs[1]);", 'ok', '7\n', '3 4');
  await check('JS syntax','javascript','const =','compile_error');
  await check('JS runtime','javascript','throw new Error("test")','runtime_error');
  await check('JS infinite loop','javascript','while(true){}','time_limit');
  await check('JS output bounds','javascript',"while(true)console.log('x'.repeat(1000))",'output_limit');
  await check('JS no host APIs','javascript','console.log(typeof fetch,typeof document,typeof indexedDB,typeof postMessage)','ok','undefined undefined undefined undefined\n');
  await check('Python stdin','python','a,b=map(int,input().split());print(a+b)','ok','7\n','3 4');
  await check('Python sys.stdin','python','import sys\nprint(sum(map(int,sys.stdin.read().split())))','ok','6\n','1 2 3\n');
  await check('Python syntax','python','def :','compile_error');
  await check('Python runtime','python','raise ValueError("test")','runtime_error');
  await check('Python infinite loop','python','while True: pass','time_limit');
  await check('Python output bounds','python','print("x"*40000)','output_limit');
  await check('Python cannot read parent DOM','python','import js\nprint(str(js.eval("typeof document")))', 'ok','undefined\n');
  await check('Python network isolation','python','import js\nprint(js.eval("typeof indexedDB"))\ntry:\n import asyncio\n asyncio.get_event_loop()\nexcept: pass\njs.fetch("/private-secret").catch(lambda x: None)\nprint("done")','ok','object\ndone\n');
  assert.equal(prohibitedRequests,0,'local code must not reach private or remote URLs');
  for (const [lang,code] of [['javascript',"console.log(Number(require('fs').readFileSync(0,'utf8'))*2)"],['python','print(int(input())*2)']]) {
    const r=await h(lang,code,'','samples',[{input:'3',expectedOutput:'6'},{input:'2',expectedOutput:'5'}]);
    assert.equal(r.passed,1);assert.equal(r.total,2);assert.equal(r.results[0].hidden,false);
    console.log('PASS '+lang+' sample pass/fail');
  }
  await ctx.setOffline(true);
  await check('JS warm offline','javascript','console.log(42)','ok','42\n');
  await check('Python warm offline','python','print(42)','ok','42\n');
  await ctx.setOffline(false);
  await check('Python XHR denied','python','import js\ntry:\n js.eval("let x=new XMLHttpRequest(); x.open(\'GET\',\'http://127.0.0.1:'+server.httpServer.address().port+'/private-secret\'); x.send()")\nexcept Exception: pass\nprint("safe")','ok','safe\n');
  await check('Python storage denied','python','import js\ntry:\n js.indexedDB.open("portal")\n print("BAD")\nexcept Exception:\n print("denied")','ok','denied\n');
  assert.equal(prohibitedRequests,0);
  await page.goto(base+'/');
  await page.evaluate(async()=>{
    const React=await import('/node_modules/.vite/deps/react.js');
    const ReactDOM=await import('/node_modules/.vite/deps/react-dom_client.js'); const createRoot=ReactDOM.createRoot ?? ReactDOM.default.createRoot;
    const {CodingWorkspace}=await import('/frontend/features/coding/CodingWorkspace.tsx');
    const root=document.createElement('div');root.id='workspace-fixture';document.body.append(root);
    const widget=React.default.createElement(CodingWorkspace,{mode:'exam',languages:['javascript'],value:{language:'javascript',source:"console.log(Number(require('fs').readFileSync(0,'utf8'))*2)"},onChange:()=>{},runContext:{contextType:'test_attempt',contextId:'synthetic',questionId:'q'},sampleTestCases:[{input:'5',expectedOutput:'10'},{input:'3',expectedOutput:'7'}]});
    createRoot(root).render(widget);
  });
  await page.getByRole('button',{name:'Run tests',exact:true}).click();
  await page.getByText('Test 1 passed',{exact:true}).waitFor();
  await page.getByText('Test 2 failed',{exact:true}).waitFor();
  await page.getByText('Preview results are not final grades',{exact:false}).waitFor();
  assert.equal(await page.locator('iframe').count(),0);
  console.log('PASS actual coding workspace sample run');
  await ctx.close();
  console.log('Local compiler real-browser checks passed.');
} finally {if(browser)await browser.close();await server.close();}