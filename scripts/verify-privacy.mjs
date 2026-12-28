import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file = p => readFileSync(p,'utf8');
const docs = Object.fromEntries(['privacy','terms','contact'].map(name => [name,file('dist/'+name+'.html')]));
for (const [name,html] of Object.entries(docs)) {
  assert.equal((html.match(/<h1(?:\s|>)/gi)||[]).length,1, name+' page needs one main heading');
  assert(/<h2(?:\s|>)/i.test(html), name+' page should expose navigable sections before JavaScript');
  assert(/<a[^>]+href="\/contact"/i.test(html),name+' lacks a direct route to Contact');
  assert(!/src=["'][^"']*(googletagmanager|google-analytics|googlesyndication)/i.test(html),name+' should not request ads or analytics');
}
assert(/biometric|Face ID/i.test(docs.privacy) && /withdraw|revok/i.test(docs.privacy) && /backup/i.test(docs.privacy),'privacy notice incomplete');
assert(/not consent to optional tracking/i.test(docs.terms),'terms must not equal tracking consent');
assert(/privacy request/i.test(docs.contact) || /privacy, corrections and deletion/i.test(docs.contact),'missing privacy request help');
const links=[...docs.contact.matchAll(/href="mailto:([^"?]+)(?:\?[^"]*)?"/g)].map(m=>m[1]);
if(links.length){
  assert.equal(links.length,3,'expected support, privacy and plain contact links');
  assert.equal(new Set(links).size,1,'contact recipients disagree');
  assert(!/example\.(com|org)|yourdomain|placeholder|localhost/i.test(links[0]),'placeholder contact email');
  assert(!docs.contact.includes('No public operator mailbox'),'configured mailbox should suppress fallback');
  console.log('Three accessible public email links point to the same address. No message was sent.');
} else {
  assert(docs.contact.includes('No public operator mailbox'),'missing mailbox must be explained honestly');
  assert(!process.argv.includes('--require-contact'),'RELEASE BLOCKER: provide the owner-approved monitored public mailbox');
  console.log('Contact help and honest fallback passed; direct email remains unconfigured.');
}
const ads=file('frontend/features/public/PublicLayout.tsx'), analytics=file('frontend/database/analytics.ts');
assert(!/adsbygoogle|googlesyndication\.com/.test(ads) && !/ReactGA|gtag\(|createElement\(/.test(analytics),'optional tags should be disabled');
console.log('Privacy, terms and contact static checks passed.');
