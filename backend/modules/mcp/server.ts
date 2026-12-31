/**
 * Stateless MCP JSON-RPC Streamable HTTP. Every POST completes as JSON or a
 * non-streaming 202 for notifications. No SSE session is opened.
 */
import { randomUUID } from 'node:crypto';
import { authenticateToken } from '../tokens/service';
import { callTool, listTools } from './tools';
import { ApiError, rateLimit, type AuthedUser } from '../core/http';
import { readBoundedJson } from '../../lib/boundedRequest';
import { MCP_BUDGETS, McpDeadlineError, currentMcpSignal, mcpPhase, mcpRequest, type McpBudgets } from './request-budget';

const PROTOCOL_VERSION='2025-06-18';
const SERVER_INFO={name:'neuroclass',version:'1.1.0'};
const MAX_BODY=1_000_000,MAX_BATCH=20;
type Id=number|string|null;
type JsonRpcRequest={jsonrpc?:string;id?:Id;method:string;params?:any};
type JsonRpcResponse={jsonrpc:'2.0';id:Id}&({result:unknown}|{error:{code:number;message:string}});
const E={parse:-32700,invalidRequest:-32600,methodNotFound:-32601,invalidParams:-32602,internal:-32603,unauthorized:-32001,rateLimit:-32002,unavailable:-32003,deadline:-32004};
const readOnly=new Set(['whoami','list_my_classrooms','get_classroom','list_tests','get_test_results','list_assignments','list_assignment_submissions','list_my_tests','get_my_result','list_my_assignments','get_my_submission']);
const checkId=(id:unknown):id is Id=>id===null||typeof id==='string'||(typeof id==='number'&&Number.isFinite(id));
function failure(id:Id,code:number,message:string):JsonRpcResponse{return {jsonrpc:'2.0',id,error:{code,message}}}
function success(id:Id,result:unknown):JsonRpcResponse{return {jsonrpc:'2.0',id,result}}
function toolError(id:Id,message:string){return success(id,{content:[{type:'text',text:'Error: '+message}],isError:true})}
function corsHeaders(origin:string|null){
  return {'Access-Control-Allow-Origin':origin||'*','Access-Control-Allow-Methods':'POST, GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization, Mcp-Protocol-Version, Mcp-Session-Id','Access-Control-Expose-Headers':'Mcp-Protocol-Version, WWW-Authenticate, Retry-After, X-NC-Request-Id','Access-Control-Max-Age':'3600',Vary:'Origin'};
}
function safeLog(id:string,phase:string,outcome:string,started:number,status?:number){
  // No token, user ID, classroom, tool arguments, or raw database error.
  console.info('[mcp]',JSON.stringify({requestId:id,phase,outcome,durationMs:Date.now()-started,...(status===undefined?{}:{status})}));
}
function deadlineResponse(r:JsonRpcRequest){
  if(r.method==='tools/call'){
    const safe=typeof r.params?.name==='string'&&readOnly.has(r.params.name);
    return toolError(r.id??null,safe?'The NeuroClass request timed out. Retry in a moment.':'The operation timed out. It may have partially completed; check NeuroClass before retrying.');
  }
  return failure(r.id??null,E.deadline,'The NeuroClass request timed out. Retry in a moment.');
}
async function dispatchOne(user:AuthedUser,r:JsonRpcRequest,budgets:McpBudgets,log:(phase:string,outcome:string)=>void):Promise<JsonRpcResponse|null>{
  const id=r.id??null;
  try{
    return await mcpPhase('tool',budgets.toolMs,async()=>{
      if(r.method==='initialize')return success(id,{protocolVersion:PROTOCOL_VERSION,capabilities:{tools:{listChanged:false}},serverInfo:SERVER_INFO,instructions:'Use list_my_classrooms to see classrooms. Every tool keeps the caller’s role.'});
      if(r.method==='notifications/initialized')return null;
      if(r.method==='ping')return success(id,{});
      if(r.method==='tools/list')return success(id,{tools:await listTools(user)});
      if(r.method==='tools/call'){
        const name=r.params?.name;
        if(typeof name!=='string'||!name||name.length>128)return failure(id,E.invalidParams,'tools/call requires a valid name.');
        try{
          const value=(await callTool(user,name,r.params?.arguments))??null;
          const text=typeof value==='string'?value:JSON.stringify(value,null,2);
          // MCP structuredContent is an object, even when a legacy tool returns an array/scalar.
          const structuredContent=typeof value==='object'&&value!==null&&!Array.isArray(value)?value:{value};
          return success(id,{content:[{type:'text',text}],structuredContent,isError:false});
        }catch(err){
          if(currentMcpSignal()?.aborted||err instanceof McpDeadlineError)throw new McpDeadlineError('tool');
          const safe=err instanceof ApiError;
          if(safe&&err.status>=500)log('tool','dependency_unavailable');
          return toolError(id,safe?err.message:'Tool execution failed. Check your inputs and try again.');
        }
      }
      return failure(id,E.methodNotFound,'Method not found.');
    });
  }catch(err){
    if(err instanceof McpDeadlineError||currentMcpSignal()?.aborted){log('tool','deadline');return deadlineResponse(r)}
    if(err instanceof ApiError&&err.status>=500){log('tool','dependency_unavailable');return failure(id,E.unavailable,'NeuroClass is temporarily unavailable. Retry in a moment.')}
    log('tool','unexpected_error');return failure(id,E.internal,'Internal server error.');
  }
}
export async function handleMcp(request:Request,budgets:McpBudgets=MCP_BUDGETS):Promise<Response>{
  const id=randomUUID(),started=Date.now(),origin=request.headers.get('origin');
  const base={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-NC-Request-Id':id,...corsHeaders(origin)};
  const log=(phase:string,outcome:string,status?:number)=>safeLog(id,phase,outcome,started,status);
  const reply=(body:unknown,status=200,extra:Record<string,string>={})=>new Response(body===null?null:JSON.stringify(body),{status,headers:{...base,...extra}});
  const challenge={'WWW-Authenticate':'Bearer realm="NeuroClass MCP"'};
  if(request.method==='OPTIONS')return reply(null,204);
  if(request.method==='GET'){
    // Remote MCP clients explicitly request an SSE stream. We are stateless;
    // 405 tells them to use POST and avoids a false stream that never completes.
    if(request.headers.get('accept')?.includes('text/event-stream')){log('transport','sse_not_supported',405);return reply({error:'Use POST for this stateless MCP server.'},405,{Allow:'POST, OPTIONS'})}
    return reply({server:SERVER_INFO,protocolVersion:PROTOCOL_VERSION,transport:'streamable-http',documentation:'https://neuroclass.pages.dev/help/mcp-integration'});
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405,{Allow:'POST, OPTIONS'});
  return mcpRequest(request.signal,budgets,async()=>{
    const token=/^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('authorization')??'')?.[1]??'';
    if(!token){log('authentication','missing_credentials',401);return reply(failure(null,E.unauthorized,'Authentication is required. Configure a private Authorization Bearer header.'),401,challenge)}
    let user:AuthedUser|null;
    try{user=await mcpPhase('authentication',budgets.authMs,()=>authenticateToken(token))}
    catch(err){
      const outcome=err instanceof McpDeadlineError?'deadline':'dependency_unavailable';
      log('authentication',outcome,503);
      return reply(failure(null,E.unavailable,'NeuroClass authentication is temporarily unavailable. Retry shortly; do not replace your token.'),503,{'Retry-After':'5'});
    }
    if(!user){log('authentication','invalid_credentials',401);return reply(failure(null,E.unauthorized,'Token is invalid, expired or revoked. Reconnect with a valid token in the private credential field.'),401,{...challenge,'WWW-Authenticate':challenge['WWW-Authenticate']+', error="invalid_token"'})}
    let payload:unknown;
    try{rateLimit('mcp:'+user.id,120,60_000);payload=await mcpPhase('body',budgets.bodyMs,()=>readBoundedJson(request,MAX_BODY,currentMcpSignal()))}
    catch(err){
      if(err instanceof McpDeadlineError){log('body','deadline',408);return reply(failure(null,E.deadline,'Request body timed out.'),408)}
      const status=err instanceof ApiError?err.status:400;
      const code=status===413?E.invalidRequest:status===429?E.rateLimit:E.parse;
      log('body','invalid_or_limited',status);
      return reply(failure(null,code,status===413?'Request is too large.':status===429?'Too many requests.':'Request body is not valid JSON.'),status);
    }
    const requests=Array.isArray(payload)?payload:[payload];
    if(requests.length===0||requests.length>MAX_BATCH)return reply(failure(null,E.invalidRequest,'Invalid or oversized request batch.'),400);
    const results:JsonRpcResponse[]=[];
    for(const raw of requests){
      if(!raw||typeof raw!=='object'||Array.isArray(raw)){results.push(failure(null,E.invalidRequest,'Invalid JSON-RPC request.'));continue}
      const r=raw as JsonRpcRequest;
      if(r.jsonrpc!=='2.0'||typeof r.method!=='string'||!r.method||r.method.length>128||(r.id!==undefined&&!checkId(r.id))){results.push(failure(null,E.invalidRequest,'Invalid JSON-RPC request.'));continue}
      if(r.id===undefined)continue; // Never execute a tool as an id-less notification.
      if(currentMcpSignal()?.aborted){results.push(deadlineResponse(r));continue}
      const result=await dispatchOne(user,r,budgets,log);if(result)results.push(result);
    }
    if(!results.length){log('transport','notification',202);return reply(null,202)}
    log('transport','completed',200);
    return reply(Array.isArray(payload)?results:results[0],200,{'Mcp-Protocol-Version':PROTOCOL_VERSION});
  });
}
