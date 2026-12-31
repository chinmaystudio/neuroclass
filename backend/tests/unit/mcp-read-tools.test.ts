import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { __setDbForTests } from '../../modules/core/http';
import { authenticateToken } from '../../modules/tokens/service';
import { callTool } from '../../modules/mcp/tools';
const token='nc_live_'+'A'.repeat(32),uid='00000000-0000-4000-8000-000000000081';
let tables:string[],roomError:any,rosterError:any,profile:any;
beforeEach(()=>{
 tables=[];roomError=null;rosterError=null;profile={uid,email:'fixture@example.invalid',displayname:'Fixture',role:'teacher',email_notifications:false};
 __setDbForTests({from(table:string){tables.push(table);const chain:any={select:()=>chain,eq:()=>chain,order:()=>chain,in:()=>chain,range:()=>chain,update:()=>chain,maybeSingle:async()=>({data:table==='api_tokens'?{id:uid,user_id:uid,revoked_at:null,expires_at:null,last_used_at:new Date().toISOString()}:profile,error:null}),then(resolve:any){return Promise.resolve(resolve(table==='classrooms'?{data:[{id:'class',name:'Fixture classroom',subject:'Test',code:'QAONLY',created_at:'2026-12-31'}],error:roomError}:{data:[{classroom_id:'class'}],error:rosterError}))}};return chain;}} as any)
});
afterEach(()=>__setDbForTests(null));
describe('real MCP read tools use the authenticated profile and fail closed',()=>{
 it('whoami performs only the two credential/profile lookups, preserving email preferences',async()=>{
   const user=await authenticateToken(token);expect(user).not.toBeNull();
   expect(await callTool(user!,'whoami',{})).toMatchObject({role:'teacher',displayName:'Fixture',emailNotifications:false});
   expect(tables).toEqual(['api_tokens','users']);
 });
 it('list classrooms reuses the verified profile and returns actual roster count',async()=>{
   const user=await authenticateToken(token);
   expect(await callTool(user!,'list_my_classrooms',{})).toMatchObject({role:'teacher',classrooms:[{id:'class',studentCount:1}]});
   expect(tables).toEqual(['api_tokens','users','classrooms','students']);
 });
 it('does not return an empty classroom list when the database query fails',async()=>{
   const user=await authenticateToken(token);roomError={code:'57014'};
   await expect(callTool(user!,'list_my_classrooms',{})).rejects.toMatchObject({status:503});
 });
 it('does not claim zero students when roster count failed',async()=>{
   const user=await authenticateToken(token);rosterError={code:'57014'};
   await expect(callTool(user!,'list_my_classrooms',{})).rejects.toMatchObject({status:503});
 });
});
