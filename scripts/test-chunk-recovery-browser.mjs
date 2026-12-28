import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const { chromium }=createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH||'playwright-core');
// Run after the production build. This tiny loopback server exposes only the
// private synthetic UI-kit shell and exact built asset filenames. It does not
// proxy any external request or run a service worker.
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  const relative=pathname==='/ui-kit'?'portal.html':(/^\/assets\/[A-Za-z0-9_.-]+$/.test(pathname)||/^\/logo(?:-light|-dark)?\.png$/.test(pathname))?pathname.slice(1):null;
  if(req.method!=='GET'||!relative){res.writeHead(404);res.end();return;}
  const types={html:'text/html',js:'application/javascript',css:'text/css',png:'image/png',woff2:'font/woff2',ttf:'font/ttf'};
  try{
    const bytes=await readFile(resolve('dist',relative));
    res.writeHead(200,{'content-type':types[relative.split('.').pop()]||'application/octet-stream','cache-control':'no-store'});
    res.end(bytes);
  }catch{res.writeHead(404);res.end();}
});
let browser;
try {
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:process.env.NC_PLAYWRIGHT_CHANNEL||'chrome',headless:true});
  // Missing module and stale-cache response returning HTML rather than JS.
  // Intercept the built fixture chunk and abort all outbound requests.
  for (const mode of ['missing','stale-html-storage-blocked']) {
    const context=await browser.newContext();
    if(mode.includes('storage-blocked'))await context.addInitScript(()=>{
      window.reloadFlagAccesses=0;
      for(const method of ['getItem','setItem']) {
        const original=Storage.prototype[method];
        Storage.prototype[method]=function(key,...args){
          if(key==='nc_chunk_reload'){window.reloadFlagAccesses++;throw new DOMException('Reload flag storage disabled','SecurityError');}
          return original.call(this,key,...args);
        };
      }
    });
    let chunkFailures=0, documentLoads=0, available=false;
    await context.route('**/*',async r=>{
      const u=new URL(r.request().url());
      if(u.origin!==base)return r.abort();
      if(r.request().resourceType()==='document'&&u.pathname==='/ui-kit')documentLoads++;
      if(!available&&/^\/assets\/UIKitShowcase-[A-Za-z0-9_-]+\.js$/.test(u.pathname)){
        chunkFailures++;
        return r.fulfill({status:mode==='missing'?404:200,contentType:'text/html',headers:{'cache-control':'no-store'},body:'<!doctype html><title>Stale asset fixture</title>'});
      }
      return r.continue();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(base+'/ui-kit');
    await page.getByRole('heading',{name:'This page could not load'}).waitFor();
    assert.equal(await page.locator('main').count(),1);
    assert(await page.getByText('This screen cannot confirm that answers were saved or submitted.',{exact:false}).isVisible());
    await page.waitForFunction(()=>document.querySelector('meta[name="robots"]')?.content.includes('noindex'));
    assert.equal(await page.locator('link[rel=canonical]').count(),0);
    assert.equal(documentLoads,1,'no unattended document reload');
    assert.equal(chunkFailures,1,'no repeated import loop');
    if(mode.includes('storage-blocked'))assert.equal(await page.evaluate(()=>window.reloadFlagAccesses),0,'recovery must not require reload-flag storage');
    // Make the synthetic asset available. Reload happens only after explicit
    // activation of the visible recovery button.
    available=true;
    const retry=page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url()===base+'/ui-kit'});
    await page.getByRole('button',{name:'Reload page'}).click();
    await retry;
    await page.getByRole('heading',{name:'NeuroClass UI kit'}).waitFor();
    assert.equal(documentLoads,2);
    assert.equal(await page.getByRole('heading',{name:'This page could not load'}).count(),0);
    assert.equal(await page.locator('main').count(),1);
    console.log('PASS '+mode+': visible recovery, no auto-reload, explicit reload recovers');
    await context.close();
  }
} finally {if(browser)await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
