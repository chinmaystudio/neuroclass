/* Runs only in an opaque-origin sandbox's dedicated worker. No app credentials. */
self.onmessage = async ({ data }) => {
  const { source, stdin, base, assets } = data;
  try {
    // Assets arrive from the trusted parent. The worker's CSP prohibits ALL network.
    // Only these in-memory, public runtime files are readable through this fetch shim.
    const files = new Map(Object.entries(assets));
    self.fetch = async (request) => {
      const url = new URL(typeof request === 'string' || request instanceof URL ? request : request.url, base);
      const file = url.href.startsWith(base) ? url.href.slice(base.length) : '';
      const bytes = files.get(file);
      if (!bytes) throw new TypeError('Network is unavailable in the local compiler');
      return new Response(bytes, {status:200,headers:{'Content-Type':file.endsWith('.wasm')?'application/wasm':'application/octet-stream'}});
    };
    const py = await self.loadPyodide({ indexURL: base, packageBaseUrl: base, fullStdLib: false });
    py.globals.set('__nc_source', source);
    py.globals.set('__nc_input', stdin);
    self.postMessage({ phase: 'running' });
    const started = performance.now();
    const result = py.runPython(
      'import io, sys, json, traceback\n' +
      'class _OutputLimit(Exception): pass\n' +
      'class _Bounded(io.StringIO):\n' +
      '    def write(self, s):\n' +
      '        remaining = 32768 - self.tell()\n' +
      '        if len(s) > remaining:\n' +
      '            super().write(s[:max(0, remaining)])\n' +
      '            raise _OutputLimit()\n' +
      '        return super().write(s)\n' +
      '_out, _err = _Bounded(), _Bounded()\n' +
      '_old = (sys.stdin, sys.stdout, sys.stderr)\n' +
      'sys.stdin, sys.stdout, sys.stderr = io.StringIO(__nc_input), _out, _err\n' +
      '_status, _compile, _exit = "ok", "", 0\n' +
      'try:\n' +
      '    _compiled = compile(__nc_source, "main.py", "exec")\n' +
      '    exec(_compiled, {"__name__":"__main__", "__file__":"main.py"})\n' +
      'except SyntaxError as e:\n' +
      '    _status, _compile, _exit = "compile_error", str(e), 1\n' +
      'except _OutputLimit:\n' +
      '    _status, _exit = "output_limit", 1\n' +
      'except MemoryError:\n' +
      '    _status, _exit = "memory_limit", 1\n' +
      'except SystemExit as e:\n' +
      '    if e.code not in (None, 0): _status, _exit = "runtime_error", 1\n' +
      'except BaseException as e:\n' +
      '    _status, _exit = "runtime_error", 1\n' +
      '    try: _err.write("".join(traceback.format_exception(type(e), e, e.__traceback__)))\n' +
      '    except _OutputLimit: _status = "output_limit"\n' +
      'finally:\n' +
      '    sys.stdin, sys.stdout, sys.stderr = _old\n' +
      'json.dumps({"status":_status,"stdout":_out.getvalue(),"stderr":_err.getvalue(),"compileOutput":_compile,"exitCode":_exit,"truncated":_status=="output_limit"})'
    );
    self.postMessage({ result: { ...JSON.parse(result), timeMs: Math.round(performance.now() - started), memoryKb: null } });
  } catch (e) {
    self.postMessage({ error: 'Python runtime: ' + String(e?.message || e).slice(0,230) });
  }
};