import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom';
import {AndroidDownloadCard} from '../frontend/features/public/AndroidDownloadCard';
import {androidRelease,iosRelease,mobileDownloads,mobileReleaseManifest} from '../frontend/config/mobileReleases';

const candidate = {channel:'stable',deviceQaPassed:true,nonDebuggable:true,verified:true,packageName:'com.app.neuroclassmobile',version:'2.0.0',build:20,bytes:40000,
  sha256:'abcdef12'.repeat(8),signerSha256:'01234567'.repeat(8),sourceCommit:'abc12'.repeat(8),
  tag:'android-v2.0.0-20',asset:'NeuroClass-2.0.0-20-release.apk'};
const android=androidRelease(candidate);
assert.equal(android?.url,'https://github.com/chinmaystudio/neuroclass_app/releases/download/android-v2.0.0-20/NeuroClass-2.0.0-20-release.apk');
const betaCandidate = {...candidate, channel:'beta', deviceQaPassed:false,
  tag:'android-v2.0.0-20-beta',asset:'NeuroClass-2.0.0-20-beta-release.apk'};
const beta = androidRelease(betaCandidate);
assert.equal(beta?.url,'https://github.com/chinmaystudio/neuroclass_app/releases/download/android-v2.0.0-20-beta/NeuroClass-2.0.0-20-beta-release.apk');
for(const input of [null,{}, {...candidate,channel:undefined},{...candidate,channel:'preview'},
  {...candidate,deviceQaPassed:false},{...candidate,deviceQaPassed:undefined},{...betaCandidate,deviceQaPassed:'false'},
  {...candidate,nonDebuggable:false},{...betaCandidate,nonDebuggable:undefined},{...betaCandidate,verified:false},
  {...betaCandidate,channel:'stable',deviceQaPassed:true},{...candidate,channel:'beta'},
  {...betaCandidate,tag:candidate.tag},{...betaCandidate,asset:candidate.asset},
  {...betaCandidate,asset:'NeuroClass-2.0.0-20-beta-debug.apk'}, {...candidate,verified:false},{...candidate,asset:'app-debug.apk'},{...candidate,tag:'apk-v1'},
  {...candidate,asset:'../different.apk'},{...candidate,url:'https://example.invalid/example.apk'},
  {...candidate,signerSha256:''},{...candidate,sha256:'abc'},{...candidate,sourceCommit:'main'},
  {...candidate,packageName:'com.example.demo'},{...candidate,build:0},{...candidate,version:'1.0.0'}]) {
  assert.equal(androidRelease(input),null,'unverified or non-versioned APK configuration');
}
// Exercise the exact React card used by /download, including the channel warning before the CTA.
function renderAndroid(input: unknown) {
  return renderToStaticMarkup(createElement(StaticRouter,{location:'/download'},
    createElement(AndroidDownloadCard,{release:androidRelease(input)})));
}
const betaPage=renderAndroid(betaCandidate),stablePage=renderAndroid(candidate),empty=renderAndroid(null);
assert(beta && android);
for (const [page,url] of [[betaPage,beta.url],[stablePage,android.url]]) {
  assert(page.includes('href="'+url+'"') && page.includes('href="/"') && page.includes(candidate.sha256));
  assert(page.includes('different key') && page.includes('Uninstalling can remove'));
}
assert(betaPage.includes('Android early-access beta') && betaPage.includes('Physical-device testing is not complete.'));
assert(betaPage.includes('For testing, not for protected exams.') && betaPage.includes('Download Android beta APK') && betaPage.includes('aria-describedby="android-beta-notice"'));
assert(betaPage.indexOf('not for protected exams')<betaPage.indexOf('href="'+beta.url+'"'));
assert(!betaPage.includes('Stable release available'));
assert(renderAndroid({...betaCandidate,deviceQaPassed:true}).includes('For testing, not for protected exams.'));
assert(!renderAndroid({...betaCandidate,deviceQaPassed:true}).includes('Physical-device testing is not complete.'));
assert(stablePage.includes('Stable release available') && !stablePage.includes('early-access beta'));
assert(empty.includes('Public release pending') && !empty.includes('.apk"'));
assert.equal(iosRelease({verified:true,appStoreId:'1234567890',version:'2.0.0'})?.url,'https://apps.apple.com/app/id1234567890');
for(const input of [null,{verified:true,appStoreId:'123/../foo',version:'2.0.0'},{verified:false,appStoreId:'1234567890',version:'2.0.0'}])assert.equal(iosRelease(input),null);
if(mobileReleaseManifest.android!==null)assert(mobileDownloads.android,'configured Android entry failed validation');
if(mobileReleaseManifest.ios!==null)assert(mobileDownloads.ios,'configured iOS entry failed validation');
const html=readFileSync('dist/download.html','utf8'),home=readFileSync('dist/index.html','utf8'),sitemap=readFileSync('dist/sitemap.xml','utf8');
assert(html.includes('Download the NeuroClass mobile app') && html.includes('iPhone and iPad') && html.includes('Android'));
assert(html.includes('href="/help"')&&html.includes('href="/"'),'website/help fallback missing');
assert((home.match(/href="\/download"/g)||[]).length>=3,'homepage should link from navigation, hero and footer');
assert(/<loc>https:\/\/[^<]+\/download<\/loc>/.test(sitemap),'not in public sitemap');
assert(!/href="[^"]*(?:\/actions\/|\/artifacts\/|releases\/latest|apk-v1|debug\.apk|javascript:|intent:)/i.test(html),'forbidden installer destination');
if(mobileDownloads.android){
  assert(html.includes('href="'+mobileDownloads.android.url+'"'));assert(html.includes(mobileDownloads.android.sha256));
  assert(html.includes(mobileDownloads.android.channel === 'beta' ? 'Android early-access beta' : 'Stable release available'));
  assert(html.includes(mobileDownloads.android.signerSha256), 'published signing certificate digest is missing');
  assert(html.includes((mobileDownloads.android.bytes / 1048576).toFixed(1) + ' MiB'), 'published installer size is missing');
  assert.equal((html.match(/href="[^"]+\.apk"/gi) || []).length, 1, 'publish exactly one pinned Android installer link');
  if (mobileDownloads.android.channel === 'beta') {
    assert(html.includes('not for protected exams'));
    assert.equal(html.includes('Physical-device testing is not complete.'), !mobileDownloads.android.deviceQaPassed);
  }
}else{assert(html.includes('Public release pending'));assert(!/href="[^"]+\.apk"/i.test(html));}
if(mobileDownloads.ios){assert(html.includes('href="'+mobileDownloads.ios.url+'"'));}else{assert(!/href="https:\/\/apps\.apple\.com/i.test(html));}
console.log('Beta/stable/pending UI, signing and device-QA gates, versioned URL allowlist, negative candidates, /download prerender, sitemap, 3 homepage entry points and both platform states passed.');
