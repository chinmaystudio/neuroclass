import test from 'node:test';
import assert from 'node:assert/strict';
import {DESKTOP_OAUTH_RECEIVER_ENABLED,registerDesktopOAuthReceiver} from '../frontend/features/auth/nativeOAuthHandoff.ts';
const URL='https://neuroclass.pages.dev/auth/callback?desktop=1', CODE='synthetic_code_1234567890';
const event=(value)=>new CustomEvent('neuroclass-desktop-oauth-code-v1',{detail:value});
const tick=()=>new Promise(r=>setImmediate(r));
test('receiver is enabled in this candidate but exact callback path required',()=>{
 assert.equal(DESKTOP_OAUTH_RECEIVER_ENABLED,true);
 for(const env of [{enabled:false,url:URL},{enabled:true,url:URL+'&token=x'},{enabled:true,url:'https://evil.test/auth/callback?desktop=1'}]){
  const target=new EventTarget(),dataset={};let n=0;
  registerDesktopOAuthReceiver({...env,target,dataset},async()=>{n++;return true;},()=>{});
  target.dispatchEvent(event(CODE));assert.equal(n,0);assert.deepEqual(dataset,{});
 }
});
test('one syntactically valid code is consumed before exchange; role not asserted',async()=>{
 const target=new EventTarget(),dataset={},codes=[],outcomes=[];
 const dispose=registerDesktopOAuthReceiver({enabled:true,url:URL,target,dataset},async c=>{codes.push(c);return true;},ok=>outcomes.push(ok));
 assert.equal(dataset.neuroclassDesktopOAuth,'ready-v1');
 target.dispatchEvent(event('token.jwt.synthetic'));assert.equal(dataset.neuroclassDesktopOAuth,'ready-v1');
 target.dispatchEvent(event(CODE));target.dispatchEvent(event(CODE));
 assert.equal(dataset.neuroclassDesktopOAuth,'consumed-v1');assert.deepEqual(codes,[CODE]);await tick();assert.deepEqual(outcomes,[true]);dispose();assert.deepEqual(dataset,{});
});
test('failed SDK exchange and disposed receiver fail closed; no code reuse',async()=>{
 const target=new EventTarget(),dataset={},out=[];
 let n=0;const dispose=registerDesktopOAuthReceiver({enabled:true,url:URL,target,dataset},async()=>{n++;throw new Error('synthetic');},ok=>out.push(ok));
 target.dispatchEvent(event(CODE));await tick();assert.deepEqual(out,[false]);
 dispose();target.dispatchEvent(event(CODE));assert.equal(n,1);assert.deepEqual(dataset,{});
});
