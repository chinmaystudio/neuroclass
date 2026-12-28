import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';

const LIMIT = 32768;
const ctx = self as unknown as { onmessage: ((event: MessageEvent) => void) | null; postMessage: (value: unknown) => void };
ctx.onmessage = async ({ data }) => {
  const { source, stdin } = data as { source: string; stdin: string };
  try {
    const qjs = await newQuickJSWASMModuleFromVariant(variant);
    const runtime = qjs.newRuntime();
    runtime.setMemoryLimit(32 * 1024 * 1024);
    runtime.setMaxStackSize(512 * 1024);
    const vm = runtime.newContext();
    let stdout = '', stderr = '', overflow = false, deadline = Infinity;
    runtime.setInterruptHandler(() => overflow || performance.now() > deadline);
    const input = vm.newString(stdin);
    vm.setProp(vm.global, '__ncInput', input); input.dispose();
    const write = vm.newFunction('__ncWrite', (stream, value) => {
      const str = vm.getString(value);
      if (vm.getString(stream) === 'err') stderr += str.slice(0, Math.max(0, LIMIT - stderr.length));
      else stdout += str.slice(0, Math.max(0, LIMIT - stdout.length));
      if (stdout.length >= LIMIT || stderr.length >= LIMIT) overflow = true;
    });
    vm.setProp(vm.global, '__ncWrite', write); write.dispose();
    const setup = vm.evalCode(
      "(()=>{const input=globalThis.__ncInput,write=globalThis.__ncWrite;delete globalThis.__ncInput;delete globalThis.__ncWrite;" +
      "const text=x=>typeof x==='string'?x:typeof x==='bigint'?x.toString()+'n':x===undefined?'undefined':JSON.stringify(x)??String(x);" +
      "const emit=(s,...a)=>write(s,a.map(text).join(' ')+'\\n');" +
      "globalThis.console=Object.freeze({log:(...a)=>emit('out',...a),info:(...a)=>emit('out',...a),warn:(...a)=>emit('err',...a),error:(...a)=>emit('err',...a)});" +
      "const fs=Object.freeze({readFileSync:(fd,enc)=>{if(fd!==0&&fd!=='/dev/stdin')throw Error('Only stdin is available');if(enc!=='utf8'&&enc!=='utf-8')throw Error('Use UTF-8 stdin');return input;}});" +
      "globalThis.require=name=>{if(name==='fs'||name==='node:fs')return fs;throw Error('Module not available in local preview: '+name);};" +
      "globalThis.process=Object.freeze({stdin:Object.freeze({}),stdout:Object.freeze({write:s=>write('out',String(s))}),stderr:Object.freeze({write:s=>write('err',String(s))})});" +
      "})();"
    );
    if (setup.error) { const detail = vm.dump(setup.error); setup.error.dispose(); throw Error(String(detail)); }
    setup.unwrap().dispose();
    ctx.postMessage({ phase: 'running' });
    const start = performance.now();
    deadline = start + 2500;
    let status = 'ok', compileOutput = '';
    const result = vm.evalCode(source, 'main.js');
    if (result.error) {
      const err = vm.dump(result.error) as { name?: string; message?: string; stack?: string };
      result.error.dispose();
      if (overflow) status = 'output_limit';
      else if (performance.now() >= deadline || /interrupted/i.test(err.message ?? '')) status = 'time_limit';
      else if (err.name === 'SyntaxError') { status = 'compile_error'; compileOutput = String(err.stack ?? err.message ?? 'Syntax error'); }
      else if (/out of memory/i.test(err.message ?? '')) status = 'memory_limit';
      else { status = 'runtime_error'; stderr += String(err.stack ?? err.message ?? 'Runtime error'); }
    } else result.unwrap().dispose();
    if (overflow) status = 'output_limit';
    const timeMs = Math.round(performance.now() - start);
    vm.dispose(); runtime.dispose();
    ctx.postMessage({ result: { status, stdout: stdout.slice(0, LIMIT), stderr: stderr.slice(0, LIMIT), compileOutput: compileOutput.slice(0, LIMIT), exitCode: status === 'ok' ? 0 : 1, timeMs, memoryKb: null, truncated: overflow } });
  } catch {
    ctx.postMessage({ error: 'The local JavaScript runtime could not start or complete. Retry in a supported browser.' });
  }
};