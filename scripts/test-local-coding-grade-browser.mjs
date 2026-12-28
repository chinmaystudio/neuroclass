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
    if(url.pathname==='/grade-fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Grade fixture</title>'});
    return route.continue();
  });
  const page=await context.newPage();
  await page.goto(base+'/grade-fixture');
  await page.evaluate(async()=>{
    const React=await import('/node_modules/.vite/deps/react.js');
    const ReactDOM=await import('/node_modules/.vite/deps/react-dom_client.js');
    const {LocalCodingGradePanel}=await import('/frontend/features/tests/LocalCodingGradePanel.tsx');
    const root=document.createElement('div');root.id='grade-fixture';document.body.append(root);
    let locked=false;
    const renderer=(ReactDOM.createRoot??ReactDOM.default.createRoot)(root);
    renderer.render(React.default.createElement(LocalCodingGradePanel,{
      language:'javascript',source:"console.log(Number(require('fs').readFileSync(0,'utf8'))*2)",
      cases:[{input:'5',expectedOutput:'10',weight:1,isHidden:false},{input:'3',expectedOutput:'not expected by student',weight:2,isHidden:true}],
      maxMarks:10,timeLimitMs:4000,disabled:false,
      claimSlot:()=>{if(locked)return null;locked=true;return()=>{locked=false;};},
      onUse:(score)=>{root.dataset.accepted=String(score);}
    }));
  });
  const fixture=page.locator('#grade-fixture');
  await fixture.getByRole('button',{name:'Suggest marks locally'}).click();
  await fixture.getByText('Suggested marks: 3.33 / 10',{exact:false}).waitFor({timeout:60000});
  assert.equal(await fixture.getAttribute('data-accepted'),null,'suggestion does not mutate draft');
  assert.equal(await fixture.getByText('Case 2 (hidden): wrong output',{exact:true}).count(),1);
  assert.equal(await page.locator('iframe').count(),0);
  assert.equal(await fixture.getByText('not expected by student',{exact:false}).count(),0);
  await fixture.getByRole('button',{name:'Use suggested marks'}).click();
  assert.equal(await fixture.getAttribute('data-accepted'),'3.33','explicit review action applies only a draft');
  console.log('PASS actual Chrome teacher grading diagnostic: weighted results, hidden output omitted, explicit draft action, isolated runner cleaned up');
  await context.close();
} finally {if(browser)await browser.close();await server.close();}
