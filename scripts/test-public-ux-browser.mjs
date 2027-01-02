import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.NC_PLAYWRIGHT_PATH || 'playwright-core');
process.env.VITE_SUPABASE_URL = 'https://auth-fixture.invalid';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'synthetic-public';
process.env.VITE_API_URL = 'https://backend-fixture.invalid';
process.env.VITE_CONTACT_EMAIL = 'support-fixture@example.invalid';
const server = await createServer({
  mode: 'test', server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error',
  plugins: [{
    name:'local-dialog-ux-fixture',
    configureServer(vite) {
      vite.middlewares.use('/__generated-questions-fixture', (_req, res) => {
        res.setHeader('Content-Type', 'text/html');
        void vite.transformIndexHtml('/__generated-questions-fixture', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/fixtures/generated-questions.tsx"></script></body></html>').then(html => res.end(html));
      });
      vite.middlewares.use('/__dialog-ux-fixture', (_req, res) => {
        res.setHeader('Content-Type', 'text/html');
        void vite.transformIndexHtml('/__dialog-ux-fixture', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/scripts/fixtures/dialog-ux.tsx"></script></body></html>').then(html => res.end(html));
      });
    }
  }]
});
let browser;
try {
  await server.listen();
  const base = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ channel: process.env.NC_PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
  const newContext = async (options={}) => {
    const ctx = await browser.newContext(options);
    await ctx.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    return ctx;
  };
  const context = await newContext({ viewport: { width: 320, height: 700 } });
  const page = await context.newPage();
  const layout = () => page.evaluate(() => ({
    viewport: innerWidth, doc: document.documentElement.scrollWidth,
    headerRight: Math.max(...[...document.querySelectorAll('[data-ui="public-header"] a,[data-ui="public-header"] button')].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => e.getBoundingClientRect().right)),
    main: document.querySelectorAll('main').length
  }));
  for (const path of ['/', '/download', '/help', '/contact', '/privacy']) {
    await page.goto(base + path);
    await page.getByRole('heading', { level: 1 }).waitFor();
    for (const width of [320, 768, 1024]) {
      await page.setViewportSize({width,height:700});
      const result = await layout();
      assert.equal(result.main,1,path+' must have a single main landmark');
      assert(result.doc <= result.viewport+1, path+' document overflow '+JSON.stringify(result));
      assert(result.headerRight <= result.viewport+1,path+' header clips '+JSON.stringify(result));
    }
    assert.equal(await page.locator('#main-content').count(),1);
  }
  await page.goto(base+'/contact');
  await page.getByRole('heading',{name:'Report harmful AI output or classroom content'}).waitFor();
  for (const [label,category] of [['Email an AI safety report','AI content'],['Email a classroom safety report','Classroom content or user']]) {
    const href = await page.getByRole('link',{name:label}).getAttribute('href');
    assert.equal(href,'mailto:support-fixture@example.invalid?subject='+encodeURIComponent('NeuroClass: Safety report - '+category));
    assert(!href.includes('body='), 'no automatic content or student metadata');
  }
  console.log('Private safety mail links use synthetic recipient and fixed category only; no email sent.');
  await page.goto(base+'/download');
  await page.getByRole('heading',{level:1,name:'Download the NeuroClass mobile app'}).waitFor();
  await page.setViewportSize({width:320,height:700});
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement?.textContent?.trim()),'Skip to content');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'main-content');

  const menu = page.getByRole('button',{name:'Open menu'});
  const drawer = page.getByRole('dialog',{name:'Menu'});
  await menu.click();
  await drawer.waitFor();
  await page.waitForFunction(()=>document.body.style.overflow==='hidden' && !!document.activeElement?.closest('[role=dialog]'));
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
  for (const direction of ['Tab','Shift+Tab']) for (let i=0;i<12;i++) {
    await page.keyboard.press(direction);
    assert(await page.evaluate(()=>Boolean(document.activeElement?.closest('[role="dialog"]'))),'drawer focus escaped');
  }
  await page.keyboard.press('Escape');
  await drawer.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.body.style.overflow==='' && document.activeElement?.getAttribute('aria-label')==='Open menu');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Open menu');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
  await menu.click();
  await drawer.getByRole('button',{name:'Sign in',exact:true}).click();
  const auth = page.getByRole('dialog',{name:'Sign in to NeuroClass'});
  await auth.waitFor();
  await drawer.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.body.style.overflow==='hidden' && document.activeElement?.getAttribute('autocomplete')==='email');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
  assert(await auth.getByLabel('Email').evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Escape');
  await auth.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.body.style.overflow==='' && document.activeElement?.getAttribute('aria-label')==='Open menu');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Open menu');
  await menu.click();
  await drawer.waitFor();
  await page.setViewportSize({width:768,height:700});
  await drawer.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.body.style.overflow==='' && document.activeElement?.id==='main-content');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'main-content');
  console.log('Public main landmarks, reflow (320/768/1024), skip navigation, drawer focus, sign-in transition and responsive closing passed.');

  await page.goto(base+'/ui-kit');
  await page.getByRole('heading',{level:1,name:'NeuroClass UI kit'}).waitFor();
  assert.equal(await page.locator('main').count(),1);
  await page.getByRole('button',{name:'Open navigation'}).click();
  const portalDrawer=page.getByRole('dialog',{name:'Navigation'});
  await portalDrawer.waitFor();
  await page.waitForFunction(()=>!!document.activeElement?.closest('[role=dialog]'));
  for(let i=0;i<12;i++) {
    await page.keyboard.press('Tab');
    assert(await page.evaluate(()=>Boolean(document.activeElement?.closest('[role="dialog"]'))),'app drawer focus escaped');
  }
  await page.setViewportSize({width:1024,height:700});
  await portalDrawer.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.body.style.overflow==='');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
  console.log('Signed-in shell UI-kit drawer breakpoint and focus passed using synthetic page.');

  await page.goto(base+'/__generated-questions-fixture');
  await page.getByLabel('Question source').selectOption('cloud'); // Local fixture only: no provider connection.
  await page.getByLabel('Topic').fill('Synthetic questions');
  await page.getByRole('button',{name:'Generate',exact:true}).click();
  await page.getByRole('button',{name:'Select resolved',exact:true}).waitFor();
  assert.equal(await page.getByText('Answer key unresolved.',{exact:false}).count(),1);
  assert.equal(await page.getByText('Duplicate answer',{exact:true}).count(),0);
  assert.equal(await page.getByText('Malformed choices',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Select resolved',exact:true}).click();
  await page.getByRole('button',{name:'Add 1 selected',exact:true}).waitFor();
  await page.getByRole('checkbox',{name:/Unmatched answer/}).check();
  await page.getByRole('button',{name:'Add 2 selected',exact:true}).click();
  const added=JSON.parse(await page.getByTestId('added').textContent());
  assert.deepEqual(added[0].correct,['blue']);
  assert.deepEqual(added[1].correct,[]);
  assert(added[1].problems.includes('Mark the correct option.'));
  console.log('AI generated question selection and teacher validation passed with synthetic provider output.');
  await page.goto(base+'/__dialog-ux-fixture');
  const beforeReport=page.url();
  await page.getByText('Report unsafe content',{exact:true}).click();
  assert.equal(await page.getByRole('link',{name:'Open an empty email draft'}).getAttribute('href'),'mailto:support-fixture@example.invalid?subject='+encodeURIComponent('NeuroClass: Safety report - AI content'));
  assert(await page.getByText('support-fixture@example.invalid',{exact:false}).isVisible());
  assert(await page.getByText('NeuroClass: Safety report - AI content',{exact:false}).isVisible());
  assert.equal(page.url(),beforeReport,'manual fallbacks do not navigate away from current work');
  await page.getByText('Report unsafe content',{exact:true}).click();
  const invalidMailboxes=await page.evaluate(async()=>{
    const {approvedMailbox}=await import('/frontend/features/public/reportContact.ts');
    return ['','x%0a@example.invalid','x@example.invalid?bcc=y@other.invalid','x,y@example.invalid','x..y@example.invalid','a@-example.invalid','a@example-.invalid','a@exam..invalid','x@example.invalid\r\n'].map(x=>approvedMailbox(x));
  });
  assert(invalidMailboxes.every(x=>x===null));
  console.log('Manual reporting fallback is selectable, non-navigating and rejects unsafe mailbox values.');
  const openParent=page.getByRole('button',{name:'Open parent'});
  const parent=page.getByRole('dialog',{name:'Parent'});
  const child=page.getByRole('dialog',{name:'Child'});
  await openParent.click();
  await parent.waitFor();
  await parent.getByRole('button',{name:'Open child'}).click();
  await child.waitFor();
  await page.waitForFunction(()=>document.activeElement?.closest('[role=dialog]')?.querySelector('h2')?.textContent==='Child');
  for(let i=0;i<6;i++) {
    await page.keyboard.press('Tab');
    assert(await child.evaluate(el=>el.contains(document.activeElement)));
  }
  await page.keyboard.press('Escape');
  await child.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Open child');
  assert(await parent.isVisible());
  assert(await parent.getByRole('button',{name:'Open child'}).evaluate(el=>el===document.activeElement));
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
  await parent.getByRole('button',{name:'Open locked'}).click();
  const locked=page.getByRole('dialog',{name:'Locked'});
  await locked.waitFor();
  await page.keyboard.press('Escape');
  assert(await locked.isVisible());
  await locked.getByRole('button',{name:'Finish locked'}).click();
  await locked.waitFor({state:'detached'});
  await parent.getByRole('button',{name:'Open child'}).click();
  await child.getByRole('button',{name:'Remove parent'}).click();
  await parent.waitFor({state:'detached'});
  assert(await child.isVisible());
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
  await page.keyboard.press('Escape');
  await child.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.body.style.overflow==='scroll' && document.activeElement?.textContent?.trim()==='Open parent');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'scroll');
  assert(await openParent.evaluate(el=>el===document.activeElement));
  console.log('Nested dialogs: topmost Escape, non-dismissible dialog, focus restore and original scroll style passed.');
  await context.close();

  const blocked = await newContext();
  await blocked.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage disabled', 'SecurityError'); } }); });
  const blockedPage = await blocked.newPage();
  const errors=[];
  blockedPage.on('pageerror',err=>errors.push(err.message));
  await blockedPage.goto(base+'/');
  await blockedPage.getByRole('heading',{level:1,name:/NeuroClass/}).waitFor();
  await blockedPage.getByRole('button',{name:'Switch to dark theme'}).click();
  await blockedPage.waitForFunction(()=>document.documentElement.classList.contains('dark'));
  assert.deepEqual(errors,[]);
  await blocked.close();
  console.log('Public home and in-memory theme toggle remain available with storage disabled.');
} finally {
  if (browser) await browser.close();
  await server.close();
}
