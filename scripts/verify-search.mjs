/**
 * Run after npm run build. Optionally set SEARCH_CHECK_ORIGIN to an authorized
 * local Pages preview or the canonical live site. Read-only, anonymous requests.
 */
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';

const root = process.argv[2] || 'dist';
const file = p => readFileSync(join(root,p),'utf8');
const xml = file('sitemap.xml');
const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]));
assert(locs.length > 0, 'empty sitemap');
const host = locs[0].origin;
const allowed = new Set(['/','/download','/help','/about','/contact','/privacy','/terms']);
const content = readFileSync('frontend/features/public/content.ts','utf8');
for (const match of content.matchAll(/slug: '([a-z0-9-]+)'/g)) allowed.add('/help/'+match[1]);
assert.deepEqual(new Set(locs.map(u=>u.pathname)), allowed, 'sitemap differs from the public route inventory');
assert.equal(locs.length, allowed.size, 'duplicate sitemap URLs');
assert(!xml.includes('<lastmod>'), 'do not stamp unchanged pages with build time');
assert(file('robots.txt').includes('Sitemap: '+host+'/sitemap.xml'), 'robots sitemap mismatch');
const canon = html => html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
const verified = new Set();
const publicGraph = html => JSON.parse(html.match(/<script id="neuroclass-public-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] || 'null');
const checkPage = (html,u) => {
  assert.equal(canon(html),u.href, 'canonical mismatch for '+u);
  assert.equal([...html.matchAll(/<h1(?:\s|>)/gi)].length,1, 'expected one server-rendered h1 at '+u);
  assert.equal([...html.matchAll(/<main(?:\s|>)/gi)].length,1,'expected one server-rendered main at '+u);
  assert(/<main[^>]*id="main-content"/i.test(html) && /href="#main-content"/i.test(html),'skip navigation missing at '+u);
  assert(!/<meta name="robots"[^>]*noindex/i.test(html),'public noindex: '+u);
  assert(html.includes('name="description"') && /<title>[^<]+<\/title>/.test(html),'missing head: '+u);
  assert(/<a[^>]+href="\/[^"]*"/.test(html),'missing crawlable internal links at '+u);
  assert(!html.includes('<div id="root"></div>'),'empty root: '+u);
  const schema=publicGraph(html); assert(schema && schema['@context']==='https://schema.org','missing public entity graph: '+u);
  const page=schema['@graph'].find(x=>x['@type']==='WebPage'); assert.equal(page.url,u.href);
  if (u.pathname.startsWith('/help/')) {
    assert((html.match(/<h2(?:\s|>)/g)||[]).length>=2,'incomplete guide '+u);
    const breadcrumb=schema['@graph'].find(x=>x['@type']==='BreadcrumbList');
    assert.deepEqual(breadcrumb.itemListElement.map(x=>x.item),[host+'/help',u.href]);
  }
};
for (const u of locs) {
  assert.equal(u.protocol,'https:'); assert.equal(u.origin,host); assert(!u.search && !u.hash);
  const html=file(u.pathname==='/'?'index.html':u.pathname.slice(1)+'.html'); checkPage(html,u);
  const title=html.match(/<title>([^<]+)<\/title>/)[1]; assert(!verified.has(title),'duplicate page title '+title); verified.add(title);
  for (const [,asset] of html.matchAll(/(?:href|src)="(\/assets\/[^"?#]+)"/g)) assert(existsSync(join(root,asset.slice(1))),'missing build asset '+asset);
}
for (const role of ['students', 'teachers']) {
  const guide = '/help/getting-started-' + role;
  assert(file('index.html').includes('href="' + guide + '"'), 'Missing homepage link to ' + guide);
  assert(file(guide.slice(1) + '.html').includes('Open NeuroClass to sign in or create an account'));
}
const home=publicGraph(file('index.html'))['@graph'];
for(const type of ['WebPage','WebSite','WebApplication','Organization']) assert.equal(home.filter(x=>x['@type']===type).length,1,'missing/duplicate '+type);
assert(home.find(x=>x['@type']==='WebSite').alternateName.includes('NeuroClass AI Classroom'));assert(file('index.html').includes('NeuroClass AI Classroom'));assert(file('about.html').includes('AlgoVerse 2026') && file('about.html').includes('github.com/chinmaystudio/neuroclass')); const app=home.find(x=>x['@type']==='WebApplication'); assert.equal(app.name,'NeuroClass'); assert.equal(app.url,host+'/');
const officialChannel = 'https://www.youtube.com/@NeuroClassAIClassroom';
assert.deepEqual(home.find(x=>x['@type']==='Organization').sameAs,[officialChannel]);
assert(file('about.html').includes('href="'+officialChannel+'"'));

assert(file('about.html').includes('https://www.pccoepune.com/pdf/samvaad/Samvaad-5%2810%29-August-2026.pdf#page=22'));
assert(file('help/engineering-college-internal-assessments-india.html').includes('Ready-to-adapt Python lab test: loops and lists'));
assert(!('aggregateRating' in app) && !('offers' in app),'do not invent software ratings or prices');
const llms=file('llms.txt');
const llmsLinks=[...llms.matchAll(/\]\((https:\/\/[^)]+)\):/g)].map(m=>m[1]);
assert.deepEqual(new Set(llmsLinks),new Set(locs.map(u=>u.href)),'documentation index mismatches sitemap');
assert(!llms.includes('nc_live_'),'credentials cannot appear in llms.txt');
for(const slug of ['agentic-classroom','classroom-assignments','mcp-integration','coding-exams-in-the-browser','creating-a-test']) assert(file('index.html').includes('href="/help/'+slug+'"'),'missing homepage feature link: '+slug);
assert(!publicGraph(file('portal.html')) && !publicGraph(file('404.html')),'no entity schema in private/missing pages');
assert(/noindex/.test(file('portal.html')) && !canon(file('portal.html')),'portal must not inherit homepage SEO');
assert(/noindex/.test(file('404.html')) && !canon(file('404.html')),'404 must not inherit homepage SEO');
const redirect=file('_redirects');
assert(!/^\/\*\s.*\s200/m.test(redirect),'wildcard soft 404');
for (const path of ['/teacher','/teacher/*','/student','/student/*','/auth/callback','/attendance/mobile-handoff','/attendance/teacher','/attendance/student','/ui-kit']) assert(redirect.includes(path+' /portal 200'),'private route lost: '+path);
console.log(allowed.size+' public pages passed raw HTML, canonical, metadata, sitemap, entity graph, llms.txt, links and assets; private and missing-page shells passed.');
if (process.env.SEARCH_CHECK_ORIGIN) {
  const origin=new URL(process.env.SEARCH_CHECK_ORIGIN).origin;
  const get=p=>fetch(new URL(p,origin),{signal:AbortSignal.timeout(15000),redirect:'manual'});
  for (const u of locs) {
    const res=await get(u.pathname); assert.equal(res.status,200,'public status: '+u.pathname);
    assert(!/noindex/i.test(res.headers.get('x-robots-tag')||''),'unexpected HTTP noindex: '+u.pathname);
    checkPage(await res.text(),u);
  }
  const robots=await get('/robots.txt'); assert.equal(robots.status,200); assert((await robots.text()).includes('Sitemap: '+host+'/sitemap.xml'));
  const map=await get('/sitemap.xml'); assert.equal(map.status,200); assert.equal((await map.text()).trim(),xml.trim());
  const index=await get('/llms.txt'); assert.equal(index.status,200); assert.equal((await index.text()).trim(),llms.trim());
  for(const p of ['/teacher','/teacher/integrations','/student/tests','/auth/callback','/attendance/mobile-handoff','/ui-kit']) {
    const res=await get(p);assert.equal(res.status,200,'private router broken: '+p);assert(/noindex/i.test(await res.text()),'missing private noindex: '+p);
  }
  for(const p of ['/unlisted-neuroclass-readiness-probe','/help/unlisted-neuroclass-guide','/assets/missing-readiness.js']) {
    const res=await get(p);assert.equal(res.status,404,'soft 404: '+p);
  }
  console.log('HTTP checks passed for '+origin+'; this does not establish Google indexing or ranking.');
}
