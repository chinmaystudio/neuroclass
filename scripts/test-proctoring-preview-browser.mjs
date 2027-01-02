import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH || 'playwright-core');
const server=await createServer({
  mode:'test',server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error',
  plugins:[{name:'local-proctoring-preview-fixture',configureServer(vite){
    vite.middlewares.use('/__proctoring-preview-fixture',(_req,res)=>{
      res.setHeader('Content-Type','text/html');
      void vite.transformIndexHtml('/__proctoring-preview-fixture','<!doctype html><html><body><div id="root"></div><script type="module" src="/scripts/fixtures/proctoring-preview.tsx"></script></body></html>').then(html=>res.end(html));
    });
  }}]
});
let browser;
try {
  await server.listen();
  const base='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({channel:process.env.NC_PLAYWRIGHT_CHANNEL||'chrome',headless:true});
  const context=await browser.newContext();
  await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/__proctoring-preview-fixture');
  const start=page.getByRole('button',{name:'Start camera',exact:true});
  await start.waitFor();
  const calls=async()=>JSON.parse(await page.locator('#preview-calls').textContent());
  assert.deepEqual(await calls(),{models:0,cameras:0,stopped:0});
  await start.click();
  await page.getByRole('alert').filter({hasText:/detection model could not load/i}).waitFor();
  assert(await start.isEnabled());
  assert.deepEqual(await calls(),{models:1,cameras:0,stopped:0});
  await start.click();
  await page.getByRole('button',{name:'Stop camera',exact:true}).waitFor();
  assert.deepEqual(await calls(),{models:2,cameras:1,stopped:0});
  await page.getByRole('button',{name:'Unmount preview',exact:true}).click();
  await page.getByRole('button',{name:'Stop camera',exact:true}).waitFor({state:'detached'});
  assert.deepEqual(await calls(),{models:2,cameras:1,stopped:1});
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS teacher preview: no unsolicited model download; offline retry; explicit camera; unmount stops stream; no unhandled errors.');
} finally {if(browser) await browser.close();await server.close();}