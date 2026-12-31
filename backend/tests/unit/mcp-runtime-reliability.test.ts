import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { authenticateToken, callTool, listTools }=vi.hoisted(()=>({authenticateToken:vi.fn(),callTool:vi.fn(),listTools:vi.fn()}));
vi.mock('../../modules/tokens/service',()=>({authenticateToken}));
vi.mock('../../modules/mcp/tools',()=>({callTool,listTools}));
import { handleMcp } from '../../modules/mcp/server';
import { ApiError } from '../../modules/core/http';
import { currentMcpSignal,mcpAwareFetch,mcpPhase,mcpRequest,type McpBudgets } from '../../modules/mcp/request-budget';
const budgets:McpBudgets={requestMs:140,authMs:35,bodyMs:30,toolMs:45,dbMs:15};
const user={id:'fixture',email:'fixture@example.invalid',user:{}};
const call=(name='whoami',id=37)=>({jsonrpc:'2.0',method:'tools/call',id,params:{name}});
const request=(payload:unknown,headers:Record<string,string>={})=>new Request('https://fixture.invalid/api/mcp',{method:'POST',headers:{Authorization:'Bearer nc_live_'+'A'.repeat(32),'Content-Type':'application/json',...headers},body:JSON.stringify(payload)});
const never=()=>new Promise<never>(()=>{});
beforeEach(()=>{vi.clearAllMocks();authenticateToken.mockResolvedValue(user);callTool.mockResolvedValue({ok:true});listTools.mockResolvedValue([{name:'whoami'}])});
afterEach(()=>{vi.unstubAllGlobals()});
describe('bounded MCP HTTP transport',()=>{
 it('returns 503 and Retry-After when authentication hangs, not a false 401',async()=>{
   authenticateToken.mockImplementationOnce(never);
   const res=await handleMcp(request(call()),budgets);
   expect(res.status).toBe(503);expect(res.headers.get('Retry-After')).toBe('5');expect(await res.json()).toMatchObject({error:{code:-32003}});
   expect(callTool).not.toHaveBeenCalled();
 });
 it('distinguishes invalid/revoked token from database failure',async()=>{
   authenticateToken.mockResolvedValueOnce(null);
   const invalid=await handleMcp(request(call()),budgets);
   expect(invalid.status).toBe(401);expect(invalid.headers.get('www-authenticate')).toContain('invalid_token');
   authenticateToken.mockRejectedValueOnce(new ApiError(503,'PRIVATE DATABASE FAILURE','unavailable'));
   const outage=await handleMcp(request(call()),budgets);
   expect(outage.status).toBe(503);expect(await outage.text()).not.toContain('PRIVATE DATABASE FAILURE');
 });
 it('keeps original request ID and returns a tool error when whoami hangs',async()=>{
   let signal:AbortSignal|undefined;
   callTool.mockImplementationOnce(()=>{signal=currentMcpSignal();return never()});
   const r=await handleMcp(request(call()),budgets);
   expect(r.status).toBe(200);expect(r.headers.get('content-type')).toBe('application/json');
   expect(await r.json()).toMatchObject({jsonrpc:'2.0',id:37,result:{isError:true,content:[{type:'text',text:expect.stringContaining('timed out') }]}});
   expect(signal?.aborted).toBe(true);
 });
 it('does not recommend blindly retrying a potentially committed write',async()=>{
   callTool.mockImplementationOnce(never);
   const r=await handleMcp(request(call('create_test')),budgets);
   expect(await r.text()).toContain('may have partially completed');
 });
 it('enforces a shared deadline for a batch and avoids starting a later mutation',async()=>{
   callTool.mockImplementation(never);
   const r=await handleMcp(request([call('whoami',1),call('list_my_classrooms',2),call('create_test',3)]),{...budgets,requestMs:55,toolMs:100});
   const body=await r.json();
   expect(body.map((x:any)=>x.id)).toEqual([1,2,3]);
   expect(body.every((x:any)=>x.result.isError)).toBe(true);
   expect(callTool).toHaveBeenCalledTimes(1);
 });
 it('returns complete JSON object structuredContent even for legacy array/string results',async()=>{
   callTool.mockResolvedValueOnce([{id:'fixture'}]);
   const r=await handleMcp(request(call('list_my_classrooms')),budgets);
   expect(await r.json()).toMatchObject({id:37,result:{isError:false,structuredContent:{value:[{id:'fixture'}]}}});
   callTool.mockResolvedValueOnce('hello');
   expect(await (await handleMcp(request(call()),budgets)).json()).toMatchObject({result:{structuredContent:{value:'hello'},content:[{type:'text',text:'hello'}]}});
 });
 it('rejects attempted GET SSE with 405 rather than a broken streaming session',async()=>{
   const r=await handleMcp(new Request('https://fixture.invalid/api/mcp',{headers:{accept:'text/event-stream'}}));
   expect(r.status).toBe(405);
   const browser=await handleMcp(new Request('https://fixture.invalid/api/mcp'));
   expect(browser.status).toBe(200);
 });
 it('bounds an unfinished request body and does not call a tool',async()=>{
   const stream=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('{'))}});
   const r=await handleMcp(new Request('https://fixture.invalid/api/mcp',{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:stream,duplex:'half'} as RequestInit),budgets);
   expect(r.status).toBe(408);expect(callTool).not.toHaveBeenCalled();
 });
 it('passes an actual database abort signal to fetch, while preserving normal web requests',async()=>{
   let signal:AbortSignal|null|undefined;
   const fetchMock=vi.fn(async(_input:RequestInfo|URL,init?:RequestInit)=>{signal=init?.signal;return await new Promise<Response>((_,reject)=>signal?.addEventListener('abort',()=>reject(signal?.reason),{once:true}))});
   vi.stubGlobal('fetch',fetchMock);
   await expect(mcpRequest(new AbortController().signal,budgets,()=>mcpPhase('query',90,()=>mcpAwareFetch('https://fixture.invalid/db')))).rejects.toBeDefined();
   expect(signal?.aborted).toBe(true);
   fetchMock.mockResolvedValueOnce(new Response('{}'));
   await mcpAwareFetch('https://fixture.invalid/non-mcp');
   expect(fetchMock.mock.calls[1][1]).toBeUndefined();
 });
});
