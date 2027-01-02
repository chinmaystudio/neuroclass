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
const links=[...docs.contact.matchAll(/href="(mailto:[^"]*)"/g)].map(m=>m[1]);
if(links.length){
  // Exactly one plain, copyable address and four category-only drafts. Match
  // the serialized hrefs so duplicate, unknown or extra headers (including
  // body/cc/bcc) cannot accidentally pass even if recipient checks succeed.
  const plain=links.filter(href=>!href.includes('?'));
  assert.equal(plain.length,1,'expected one plain operator contact link');
  const mailbox=plain[0].slice('mailto:'.length);
  const parts=mailbox.split('@');
  assert.equal(parts.length,2,'expected one mailbox');
  const [local,domain]=parts;
  assert(mailbox.length<=254 && local.length<=64 && /^[A-Za-z0-9_+.-]+$/.test(local) &&
    !local.startsWith('.') && !local.endsWith('.') && !local.includes('..') &&
    domain.split('.').length>=2 && domain.split('.').every(label=>/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label)),
    'malformed operator mailbox');
  assert(!/example\.(com|org|invalid)|yourdomain|placeholder|localhost/i.test(mailbox),'placeholder contact email');
  const subjects=['Product support','Safety report - AI content','Safety report - Classroom content or user','Privacy request'];
  const expected=[plain[0],...subjects.map(subject=>'mailto:'+mailbox+'?subject='+encodeURIComponent('NeuroClass: '+subject))];
  assert.equal(links.length,expected.length,'expected one plain contact link and four category-only drafts');
  assert.deepEqual(new Set(links),new Set(expected),'contact recipients, categories or query headers disagree');
  assert(!docs.contact.includes('No public operator mailbox'),'configured mailbox should suppress fallback');
  console.log('Five accessible public email links point to one address; category-only drafts contain no body, cc or bcc. No message was sent.');
} else {
  assert(docs.contact.includes('No public operator mailbox'),'missing mailbox must be explained honestly');
  assert(!process.argv.includes('--require-contact'),'RELEASE BLOCKER: provide the owner-approved monitored public mailbox');
  console.log('Contact help and honest fallback passed; direct email remains unconfigured.');
}
const ads=file('frontend/features/public/PublicLayout.tsx'), analytics=file('frontend/database/analytics.ts');
assert(!/adsbygoogle|googlesyndication\.com/.test(ads) && !/ReactGA|gtag\(|createElement\(/.test(analytics),'optional tags should be disabled');
console.log('Privacy, terms and contact static checks passed.');

// Long policies stay navigable in the HTML that people receive before JS starts.
for (const [kind,page] of [['privacy',docs.privacy],['terms',docs.terms]]) {
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size,kind+' page contains duplicate IDs');
  const fragments = [...page.matchAll(/href="#([^"]+)"/g)].map(m=>m[1]);
  assert(fragments.every(target=>ids.includes(target)),kind+' page has a broken jump link');
  const headings = [...page.matchAll(/<h2\b[^>]*\bid="([^"]+)"[^>]*>\d+\./g)].map(m=>m[1]);
  assert(headings.length>=10 && headings.every(h=>fragments.includes(h)),kind+' contents do not cover the policy');
  assert(ids.includes(kind+'-summary') && ids.includes(kind+'-contents'),kind+' lacks its summary or contents');
  assert(page.includes('Back to contents'),kind+' has no return navigation');
  const plain = page.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&[^;]+;/g,' ').replace(/\s+/g,' ').trim();
  console.log(kind+': '+headings.length+' linked sections, '+plain.split(' ').length+' words including navigation.');
}
