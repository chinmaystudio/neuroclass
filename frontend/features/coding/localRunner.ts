import type { LanguageId, RunResult } from '../lms/types';
type Execution = NonNullable<RunResult['run']>;
const MAX_OUTPUT = 32768;
const MAX_INPUT = 65536;
const MAX_SAMPLES = 50;
const STARTUP_MS = 45000;
const RUN_MS = 4000;
const STATUSES = new Set(['ok','compile_error','runtime_error','time_limit','memory_limit','output_limit','internal_error']);

export function supportsLocalRun(language: LanguageId): boolean {
  return language === 'python' || language === 'javascript';
}

export function localOutputMatches(actual: string, expected: string): boolean {
  const normalize = (value: string) => value.replace(/\r\n?/g, '\n').split('\n').map(line => line.replace(/[ \t]+$/g, '')).join('\n').replace(/\n+$/g, '');
  return normalize(actual) === normalize(expected);
}

function timeoutResult(): Execution {
  return { status:'time_limit', stdout:'', stderr:'Local execution exceeded the time limit.', compileOutput:'', exitCode:null, timeMs:RUN_MS, memoryKb:null, truncated:false };
}

function validateResult(value: unknown): Execution | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.status !== 'string' || !STATUSES.has(v.status) || typeof v.stdout !== 'string' || typeof v.stderr !== 'string' || typeof v.compileOutput !== 'string') return null;
  return { status:v.status, stdout:v.stdout.slice(0,MAX_OUTPUT), stderr:v.stderr.slice(0,MAX_OUTPUT), compileOutput:v.compileOutput.slice(0,MAX_OUTPUT), exitCode:typeof v.exitCode==='number' && Number.isFinite(v.exitCode)?v.exitCode:null, timeMs:typeof v.timeMs==='number' && Number.isFinite(v.timeMs)?Math.max(0,Math.round(v.timeMs)):null, memoryKb:null, truncated:v.truncated===true||v.stdout.length>MAX_OUTPUT||v.stderr.length>MAX_OUTPUT };
}

const FRAME_SCRIPT = [
  "window.addEventListener('message', e => {",
  "  if (e.source !== parent || !e.data || e.data.kind !== 'neuroclass-local-start') return;",
  "  let worker, url;",
  "  try {",
  "    url = URL.createObjectURL(new Blob([e.data.workerSource], {type:'text/javascript'}));",
  "    worker = new Worker(url, {type:e.data.module?'module':'classic'});",
  "    worker.onmessage = m => parent.postMessage({kind:'neuroclass-local-event', token:e.data.token, payload:m.data}, '*');",
  "    worker.onerror = err => parent.postMessage({kind:'neuroclass-local-event', token:e.data.token, payload:{error:'Local runtime could not load: '+(err.message||'worker error')}}, '*');",
  "    window.addEventListener('pagehide', () => {worker.terminate(); URL.revokeObjectURL(url);}, {once:true});",
  "    worker.postMessage(e.data.request);",
  "  } catch { parent.postMessage({kind:'neuroclass-local-event', token:e.data.token, payload:{error:'Your browser could not isolate the local runtime.'}}, '*'); }",
  "}, {once:true});",
].join('\n');

type RuntimeAssets = { script: string; assets: Record<string, ArrayBuffer> };
const sourceCache = new Map<LanguageId, Promise<RuntimeAssets>>();
async function assetFetch(base: URL, name: string): Promise<Response> {
  const r = await fetch(new URL(name,base), {credentials:'omit',redirect:'error',signal:AbortSignal.timeout(STARTUP_MS)});
  if (!r.ok) throw Error('Local runtime assets are temporarily unavailable.');
  return r;
}
function workerSource(language: LanguageId, base: URL): Promise<RuntimeAssets> {
  let existing = sourceCache.get(language);
  if (!existing) {
    existing = (async () => {
      if (language==='javascript') return {script:await (await assetFetch(base,'javascript-worker.js')).text(),assets:{}};
      const jsNames=['pyodide.js','pyodide.asm.js','python-worker.js'];
      const names=['pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json'];
      const [scripts,binaries]=await Promise.all([
        Promise.all(jsNames.map(async n=>(await assetFetch(base,n)).text())),
        Promise.all(names.map(async n=>[n,await (await assetFetch(base,n)).arrayBuffer()] as const)),
      ]);
      return {script:scripts.join('\n;\n'),assets:Object.fromEntries(binaries)};
    })().catch(e => { sourceCache.delete(language); throw e; });
    sourceCache.set(language,existing);
  }
  return existing;
}

async function execute(language: LanguageId, source: string, stdin: string, signal?: AbortSignal): Promise<Execution> {
  if (!supportsLocalRun(language)) throw Error('This language needs the trusted server runner.');
  if (source.length>MAX_INPUT || stdin.length>MAX_INPUT) throw Error('Local preview supports up to 64 KB of code and input.');
  if (signal?.aborted) throw new DOMException('Cancelled','AbortError');
  const base = new URL('/local-runner/v1/', window.location.origin);
  const runtime = await workerSource(language, base);
  if (signal?.aborted) throw new DOMException('Cancelled','AbortError');
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox','allow-scripts'); // Never grant same-origin, forms, popups or navigation.
    iframe.referrerPolicy = 'no-referrer';
    iframe.style.display = 'none';
    iframe.title = 'Isolated local code preview';
    const token = crypto.randomUUID();
    let timer: ReturnType<typeof setTimeout>;
    let settled = false;
    let started = false;
    const cleanup = () => {
      clearTimeout(timer); window.removeEventListener('message', onMessage);
      signal?.removeEventListener('abort', abort);
      iframe.remove(); // Destroy opaque frame and its dedicated worker on every exit.
    };
    const fail = (e: Error) => { if(settled)return;settled=true;cleanup();reject(e); };
    const finish = (r: Execution) => { if(settled)return;settled=true;cleanup();resolve(r); };
    const abort = () => fail(new DOMException('Cancelled','AbortError'));
    const onMessage = (event: MessageEvent) => {
      if(event.source!==iframe.contentWindow || event.origin!=='null' || event.data?.kind!=='neuroclass-local-event' || event.data.token!==token) return;
      const p=event.data.payload;
      if(p?.phase==='running' && !started) { started=true;clearTimeout(timer);timer=setTimeout(()=>finish(timeoutResult()),RUN_MS);return; }
      if(typeof p?.error==='string') { fail(Error(p.error.slice(0,300)));return; }
      const result=validateResult(p?.result);
      if(result) finish(result); else fail(Error('Local runtime returned an invalid response.'));
    };
    // Opaque srcdoc + dedicated worker: no portal origin storage or DOM, no
    // external network, no navigation. All runtime assets are passed in memory.
    const policy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; img-src 'none'; style-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none';";
    iframe.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '"><script>' + FRAME_SCRIPT + '</script>';
    window.addEventListener('message',onMessage);
    signal?.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>fail(Error('Local compiler did not load in time. Check your connection for the first download.')),STARTUP_MS);
    iframe.onload = () => iframe.contentWindow?.postMessage({kind:'neuroclass-local-start', token, workerSource:runtime.script, module:false, request:{source,stdin,base:base.href,assets:runtime.assets}},'*');
    document.body.appendChild(iframe);
  });
}

export async function runLocalPreview(language: LanguageId, source: string, mode: 'custom'|'samples', stdin: string, cases: Array<{input:string;expectedOutput:string}>, signal?: AbortSignal): Promise<RunResult> {
  if(mode==='custom') return { mode, run:await execute(language,source,stdin,signal) };
  if(cases.length>MAX_SAMPLES) throw Error('Local preview supports up to 50 preview cases at once.');
  const results: NonNullable<RunResult['results']> = [];
  for(let i=0;i<cases.length;i++){
    const c=cases[i];
    const response=await execute(language,source,c.input,signal);
    if(response.status==='compile_error') return {mode,compileError:response.compileOutput,total:cases.length,passed:0};
    results.push({testCaseId:'local-'+i,hidden:false,passed:response.status==='ok'&&!response.truncated&&localOutputMatches(response.stdout,c.expectedOutput),weight:1,status:response.status,timeMs:response.timeMs,stdout:response.stdout,expectedOutput:c.expectedOutput,input:c.input,stderr:response.stderr});
  }
  return {mode,results,total:results.length,passed:results.filter(r=>r.passed).length};
}