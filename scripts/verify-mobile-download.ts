import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {androidRelease,iosRelease,mobileDownloads,mobileReleaseManifest} from '../frontend/config/mobileReleases';

const candidate = {verified:true,packageName:'com.app.neuroclassmobile',version:'2.0.0',build:20,bytes:40000,
  sha256:'abcdef12'.repeat(8),signerSha256:'01234567'.repeat(8),sourceCommit:'abc12'.repeat(8),
  tag:'android-v2.0.0-20',asset:'NeuroClass-2.0.0-20-release.apk'};
const android=androidRelease(candidate);
assert.equal(android?.url,'https://github.com/chinmaystudio/neuroclass_app/releases/download/android-v2.0.0-20/NeuroClass-2.0.0-20-release.apk');
for(const input of [null,{}, {...candidate,verified:false},{...candidate,asset:'app-debug.apk'},{...candidate,tag:'apk-v1'},
  {...candidate,asset:'../different.apk'},{...candidate,url:'https://example.invalid/example.apk'},
  {...candidate,signerSha256:''},{...candidate,sha256:'abc'},{...candidate,sourceCommit:'main'},
  {...candidate,packageName:'com.example.demo'},{...candidate,build:0},{...candidate,version:'1.0.0'}]) {
  assert.equal(androidRelease(input),null,'unverified or non-versioned APK configuration');
}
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
}else{assert(html.includes('Public release pending'));assert(!/href="[^"]+\.apk"/i.test(html));}
if(mobileDownloads.ios){assert(html.includes('href="'+mobileDownloads.ios.url+'"'));}else{assert(!/href="https:\/\/apps\.apple\.com/i.test(html));}
console.log('Release allowlist, negative candidates, /download prerender, sitemap, 3 homepage entry points and both platform states passed.');
