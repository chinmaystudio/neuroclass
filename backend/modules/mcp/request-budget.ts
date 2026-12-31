/**
 * Request-local MCP deadlines. The shared Supabase client uses this fetch
 * wrapper, but requests outside MCP retain the normal fetch behavior.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
export type McpBudgets={requestMs:number;authMs:number;bodyMs:number;toolMs:number;dbMs:number};
export const MCP_BUDGETS:McpBudgets={requestMs:20_000,authMs:5_000,bodyMs:5_000,toolMs:20_000,dbMs:10_000};
export class McpDeadlineError extends Error {
  constructor(public readonly phase:string){super('MCP '+phase+' deadline exceeded');this.name='McpDeadlineError'}
}
type Context={signal:AbortSignal;dbMs:number};
const context=new AsyncLocalStorage<Context>();
export function currentMcpSignal(){return context.getStore()?.signal}
export async function mcpRequest<T>(requestSignal:AbortSignal,budgets:McpBudgets,action:()=>Promise<T>):Promise<T>{
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(new McpDeadlineError('request')),budgets.requestMs);
  const signal=AbortSignal.any([controller.signal,requestSignal]);
  try{return await context.run({signal,dbMs:budgets.dbMs},action)}finally{clearTimeout(timer)}
}
/** Even a broken adapter that never settles receives a bounded response. */
export async function mcpPhase<T>(phase:string,ms:number,action:()=>Promise<T>):Promise<T>{
  const parent=context.getStore();
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(new McpDeadlineError(phase)),ms);
  const signal=parent?AbortSignal.any([parent.signal,controller.signal]):controller.signal;
  let unlisten=()=>{};
  try{
    if(signal.aborted)throw new McpDeadlineError(phase);
    const timeout=new Promise<never>((_,reject)=>{
      const onAbort=()=>reject(signal.reason instanceof McpDeadlineError?signal.reason:new McpDeadlineError(phase));
      signal.addEventListener('abort',onAbort,{once:true});unlisten=()=>signal.removeEventListener('abort',onAbort);
    });
    const work=context.run({signal,dbMs:parent?.dbMs??MCP_BUDGETS.dbMs},()=>Promise.resolve().then(()=>{if(signal.aborted)throw new McpDeadlineError(phase);return action()}));
    return await Promise.race([timeout,work]);
  }finally{clearTimeout(timer);unlisten()}
}
/** Apply an actual AbortSignal to Supabase network requests, including body reads. */
export const mcpAwareFetch:typeof fetch=(input,init)=>{
  const active=context.getStore();
  if(!active)return globalThis.fetch(input,init);
  const signals=[active.signal,AbortSignal.timeout(active.dbMs)];
  if(init?.signal)signals.push(init.signal);
  if(input instanceof Request)signals.push(input.signal);
  return globalThis.fetch(input,{...init,signal:AbortSignal.any(signals)});
};
