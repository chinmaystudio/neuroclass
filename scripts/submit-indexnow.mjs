/**
 * Notify participating search engines of materially changed public NeuroClass pages.
 * Key is public proof of site control, NOT an account credential.
 * Usage after verified production deploy: node scripts/submit-indexnow.mjs / /about /help/example
 * Never submit private routes, guessed URLs, or unchanged pages repeatedly.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const origin = 'https://neuroclass.pages.dev';
const keyPath = new URL('../public/indexnow-verification.txt', import.meta.url);
const key = readFileSync(keyPath, 'utf8').trim();
assert.match(key, /^[a-f0-9]{32}$/);
const paths = [...new Set(process.argv.slice(2))];
assert(paths.length && paths.length <= 100, 'Pass 1–100 materially changed public paths');
assert(paths.every(x => x.startsWith('/') && !x.startsWith('//') && !/[?#]/.test(x)), 'Use canonical site paths only');
const keyLocation = origin + '/indexnow-verification.txt';
const sitemap = await fetch(origin + '/sitemap.xml', {redirect:'error', signal:AbortSignal.timeout(20000)});
assert.equal(sitemap.status, 200);
const sitemapText = await sitemap.text();
const allowed = new Set([...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]));
const urlList = paths.map(x => new URL(x, origin).href);
assert(urlList.every(x => allowed.has(x)), 'Every submitted URL must appear in the current public sitemap');
const publishedKey = await fetch(keyLocation, {redirect:'error',signal:AbortSignal.timeout(20000)});
assert.equal(publishedKey.status,200);
assert.equal((await publishedKey.text()).trim(),key,'Site verification file differs; deploy first');
const result = await fetch('https://api.indexnow.org/IndexNow', {
  method:'POST', headers:{'Content-Type':'application/json; charset=utf-8'},
  body: JSON.stringify({host:new URL(origin).hostname,key,keyLocation,urlList}),
  signal:AbortSignal.timeout(20000)
});
console.log('IndexNow HTTP ' + result.status + '; submitted ' + urlList.length + ' changed public URL(s).');
assert([200,202].includes(result.status),'IndexNow did not accept submission; inspect status, do not automatically retry');
console.log('Submission accepted; crawl/index/ranking are not guaranteed.');
