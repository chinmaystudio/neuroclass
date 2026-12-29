import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECOVERY_STORAGE_KEY, readRecoveryLocation, recoveryStorage, validNewPassword } from '../frontend/features/auth/recoveryPolicy';
const url=(path:string)=>new URL(path,'https://neuroclass.example.invalid');
test('only dedicated clean recovery route and one bounded PKCE code are accepted',()=>{
  assert.deepEqual(readRecoveryLocation(url('/auth/recovery')),{kind:'request'});
  assert.deepEqual(readRecoveryLocation(url('/auth/recovery?code=synthetic-code-1234')),{kind:'exchange',code:'synthetic-code-1234'});
  for(const path of ['/auth/callback?code=synthetic-code-1234','/auth/recovery?code=x','/auth/recovery?code=synthetic-code-1234&code=synthetic-code-9999','/auth/recovery?code=synthetic-code-1234&redirect_to=https://other.invalid','/auth/recovery#error=access_denied','/auth/recovery#access_token=secret','/auth/recovery?error=access_denied']) assert.deepEqual(readRecoveryLocation(url(path)),{kind:'invalid'});
});
test('only isolated verifier persists, sessions stay in memory and verifier expires',()=>{
 const map=new Map<string,string>();let now=1000;
 const store={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},removeItem:(k:string)=>{map.delete(k)}};
 const one=recoveryStorage(store,()=>now);
 const key=RECOVERY_STORAGE_KEY+'-code-verifier';
 one.storage.setItem(key,'synthetic-recovery-verifier');
 one.storage.setItem(RECOVERY_STORAGE_KEY,'fake-session-token');
 assert.deepEqual([...map.keys()],[key]);
 const two=recoveryStorage(store,()=>now);
 assert.equal(two.storage.getItem(key),'synthetic-recovery-verifier');
 assert.equal(two.storage.getItem(RECOVERY_STORAGE_KEY),null);
 one.clearSession(); assert.equal(one.storage.getItem(RECOVERY_STORAGE_KEY),null);
 now+=60*60*1000;
 assert.equal(two.storage.getItem(key),null); assert.equal(map.size,0);
});
test('new passwords require matching nontrivial length',()=>{
 assert(!validNewPassword('123','123'));
 assert(!validNewPassword('synthetic-password','different-password'));
 assert(!validNewPassword(' '.repeat(12),' '.repeat(12)));
 assert(validNewPassword('synthetic-password','synthetic-password'));
});
